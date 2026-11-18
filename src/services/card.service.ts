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
import { mapWithConcurrency } from '../utils/concurrency'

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
        if (cards.length === 0) return []

        const creditIds = cards.filter((c) => c.hasCredit).map((c) => c.id)
        const debitIds = cards.filter((c) => c.hasDebit).map((c) => c.id)

        // Somas de todos os cartões de uma vez (antes: o histórico inteiro de
        // cada cartão, e 2 somas por conta, um cartão depois do outro).
        // - Crédito: limite disponível é reduzido por TUDO que ainda não foi
        //   pago — a fatura do ciclo atual E qualquer fatura anterior vencida
        //   sem pagar (comprometido até ser paga de fato).
        // - Débito: saldo = receitas pagas − despesas pagas.
        // Cartão combinado (crédito + débito) recebe os dois cálculos.
        // Cartão/conta vinculado à Pluggy: saldo, limite e fatura são os do
        // banco (`bank`); os cálculos pelos registros valem pro cartão manual.
        const [spentByCard, balanceByCard, bankInfo] = await Promise.all([
            this.statsRepository.sumPendingExpenseByCards(userId, creditIds),
            this.statsRepository.getAccountBalances(userId, debitIds),
            this.bankSyncService
                ? this.bankSyncService.getCardsBankInfo(cards.map((c) => c.id))
                : Promise.resolve({ byCard: new Map(), bankCreditCardIds: new Set<string>() }),
        ])

        // Fatura aberta ainda é por cartão (resolve/cria a fatura do ciclo), mas
        // 2 cartões por vez em vez de um só — sem esgotar o pool de conexões,
        // que era o motivo de antes ser tudo em fila.
        const openInvoices = await mapWithConcurrency(cards, 2, async (card) => {
            if (!card.hasCredit || !this.bankSyncService) return null
            const bankLinked = !!bankInfo.byCard.get(card.id)?.credit || bankInfo.bankCreditCardIds.has(card.id)
            return this.bankSyncService.getOpenInvoice(card.id, bankLinked).catch(() => null)
        })

        return cards.map((card, index) => {
            const bank = bankInfo.byCard.get(card.id) ?? null
            const spentAmount = card.hasCredit ? spentByCard.get(card.id) ?? 0 : 0
            let calculatedBalance = card.hasDebit ? balanceByCard.get(card.id) ?? 0 : 0
            if (bank?.account) calculatedBalance = bank.account.balance
            const investmentTotal = card.savings.reduce((sum, goal) => sum + Number(goal.currentAmount), 0)
            return { ...card, spentAmount, calculatedBalance, investmentTotal, bank, openInvoice: openInvoices[index] }
        })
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
