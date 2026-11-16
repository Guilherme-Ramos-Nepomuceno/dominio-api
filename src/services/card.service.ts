import { injectable, inject } from 'tsyringe'
import { ICardRepository, CardWithSavings } from '../types/protocols/card-repository.protocol'
import { ICardUseCase, CreateCardDTO, CardResponse } from '../types/usecases/card.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IStatsRepository } from '../types/protocols/stats-repository.protocol'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'
import { Card } from '@prisma/client'
import { getBankInvoiceDefaults } from '../utils/bank-invoice-defaults'
import { IPluggyBankSyncUseCase } from '../types/usecases/pluggy-bank-sync.usecase'

@injectable()
export class CardService implements ICardUseCase {
    constructor(
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.StatsRepository)
        private statsRepository: IStatsRepository,
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.SavingsRepository)
        private savingsRepository: ISavingsRepository,
        @inject(TOKENS.PluggyBankSyncService)
        private bankSyncService?: IPluggyBankSyncUseCase,
    ) { }

    async create(userId: string, data: CreateCardDTO): Promise<Card> {
        // Sem fechamento/vencimento informados, usa um padrão aproximado por
        // banco — só um ponto de partida, editável a qualquer momento (no
        // cartão, ou por fatura individual, quando o real divergir um pouco).
        if (data.hasCredit && (data.closingDate === undefined || data.dueDate === undefined)) {
            const fallback = getBankInvoiceDefaults(data.bankName)
            data = {
                ...data,
                closingDate: data.closingDate ?? fallback.closingDate,
                dueDate: data.dueDate ?? fallback.dueDate,
            }
        }

        return this.cardRepository.create({ ...data, userId })
    }

    async findAll(userId: string): Promise<CardResponse[]> {
        const cards = await this.cardRepository.findAll(userId)

        // Um cartão de cada vez: em paralelo, cada cartão abria até 3 consultas
        // ao mesmo tempo, e com vários cartões (mais as outras chamadas da
        // tela) o pool de conexões do Prisma esgotava e a consulta estourava o
        // tempo de espera.
        // Cartão/conta vinculado à Pluggy: saldo, limite e fatura são os do
        // banco (`bank`). Os cálculos pelos registros abaixo continuam valendo
        // pra quem não tem vínculo (cartão manual).
        const bankByCard = this.bankSyncService ? await this.bankSyncService.getCardBankData(cards.map((c) => c.id)) : new Map()

        const processedCards: CardResponse[] = []
        for (const card of cards) {
            let calculatedBalance = 0
            let spentAmount = 0

            // Cartão combinado (crédito + débito) recebe os dois cálculos ao
            // mesmo tempo — antes era um `if/else`, mutuamente exclusivo.
            if (card.hasCredit) {
                // Limite disponível é reduzido por TUDO que ainda não foi pago —
                // a fatura do ciclo atual em aberto E qualquer fatura anterior já
                // fechada mas vencida sem pagar. Antes só contava o ciclo atual,
                // então uma fatura atrasada "liberava" limite que na vida real
                // continua comprometido até ser paga de fato.
                const cardTransactions = await this.statsRepository.getAllTransactionsByCard(userId, card.id)
                spentAmount = cardTransactions
                    .filter((t: any) => t.status === 'PENDING' && (t.category?.type ?? t.type) === 'EXPENSE')
                    .reduce((sum: number, t: any) => sum + Number(t.amount), 0)
            }
            if (card.hasDebit) {
                calculatedBalance = await this.statsRepository.getAccountBalance(userId, card.id)
            }

            const investmentTotal = card.savings.reduce((sum, goal) => sum + Number(goal.currentAmount), 0)

            const bank = bankByCard.get(card.id) ?? null
            if (bank?.account) calculatedBalance = bank.account.balance

            let openInvoice: CardResponse['openInvoice'] = null
            if (card.hasCredit && this.bankSyncService) {
                const bankLinked = !!bank?.credit || (await this.bankSyncService.cardHasBankCredit(card.id))
                openInvoice = await this.bankSyncService.getOpenInvoice(card.id, bankLinked).catch(() => null)
            }

            processedCards.push({ ...card, spentAmount, calculatedBalance, investmentTotal, bank, openInvoice })
        }

        return processedCards
    }

    async findById(userId: string, id: string): Promise<CardWithSavings> {
        const card = await this.cardRepository.findById(id)
        if (!card || card.userId !== userId) {
            throw new AppError('Cartão não encontrado', 404)
        }
        return card
    }

    async update(userId: string, id: string, data: Partial<CreateCardDTO>): Promise<Card> {
        await this.findById(userId, id)
        // Cartão de crédito vinculado ao banco: limite, fechamento e vencimento
        // são sempre os do banco (atualizados a cada sync) — ignora edição.
        if (this.bankSyncService && (await this.bankSyncService.cardHasBankCredit(id))) {
            const { limit: _limit, closingDate: _closing, dueDate: _due, ...rest } = data
            data = rest
        }
        return this.cardRepository.update(id, data)
    }

    async delete(userId: string, id: string): Promise<Card> {
        await this.findById(userId, id)
        return this.cardRepository.delete(id)
    }

    // Mescla um cartão existente (ex: débito) com outro (ex: crédito) num só —
    // reatribui as transações e reservas do "absorvido" para o "principal", une
    // as capacidades (crédito/débito) e apaga o registro que sobrou vazio.
    async merge(userId: string, primaryId: string, secondaryId: string): Promise<Card> {
        if (primaryId === secondaryId) {
            throw new AppError('Selecione dois cartões diferentes para mesclar.', 400)
        }

        const primary = await this.findById(userId, primaryId)
        const secondary = await this.findById(userId, secondaryId)

        await this.transactionRepository.reassignCard(userId, secondary.id, primary.id)
        await this.savingsRepository.reassignCard(userId, secondary.id, primary.id)

        const merged = await this.cardRepository.update(primary.id, {
            hasCredit: primary.hasCredit || secondary.hasCredit,
            hasDebit: primary.hasDebit || secondary.hasDebit,
        })

        await this.cardRepository.delete(secondary.id)

        return merged
    }
}
