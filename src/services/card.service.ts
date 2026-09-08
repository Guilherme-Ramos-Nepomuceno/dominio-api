import { injectable, inject } from 'tsyringe'
import { ICardRepository, CardWithSavings } from '../types/protocols/card-repository.protocol'
import { ICardUseCase, CreateCardDTO, CardResponse } from '../types/usecases/card.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IStatsRepository } from '../types/protocols/stats-repository.protocol'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'
import { Card } from '@prisma/client'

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
    ) { }

    async create(userId: string, data: CreateCardDTO): Promise<Card> {
        return this.cardRepository.create({ ...data, userId })
    }

    async findAll(userId: string): Promise<CardResponse[]> {
        const cards = await this.cardRepository.findAll(userId)
        const now = new Date()

        const processedCards: CardResponse[] = await Promise.all(
            cards.map(async (card) => {
                let calculatedBalance = 0
                let spentAmount = 0

                // Cartão combinado (crédito + débito) recebe os dois cálculos ao
                // mesmo tempo — antes era um `if/else`, mutuamente exclusivo.
                if (card.hasCredit) {
                    const monthTransactions = await this.statsRepository.getMonthlyTransactions(
                        userId,
                        now.getFullYear(),
                        now.getMonth() + 1,
                    )
                    spentAmount = monthTransactions
                        .filter((t) => t.cardId === card.id && t.status !== 'CANCELLED' && (t.category as any)?.type === 'EXPENSE')
                        .reduce((sum, t) => sum + Number(t.amount), 0)
                }
                if (card.hasDebit) {
                    calculatedBalance = await this.statsRepository.getAccountBalance(userId, card.id)
                }

                const investmentTotal = card.savings.reduce((sum, goal) => sum + Number(goal.currentAmount), 0)

                return {
                    ...card,
                    spentAmount,
                    calculatedBalance,
                    investmentTotal,
                }
            }),
        )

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
