import { injectable, inject } from 'tsyringe'
import { ICardRepository, CardWithSavings } from '../types/protocols/card-repository.protocol'
import { ICardUseCase, CreateCardDTO, CardResponse } from '../types/usecases/card.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IStatsRepository } from '../types/protocols/stats-repository.protocol'
import { Card } from '@prisma/client'

@injectable()
export class CardService implements ICardUseCase {
    constructor(
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.StatsRepository)
        private statsRepository: IStatsRepository,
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

                if (card.type === 'CREDIT') {
                    const monthTransactions = await this.statsRepository.getMonthlyTransactions(
                        userId,
                        now.getFullYear(),
                        now.getMonth() + 1,
                    )
                    spentAmount = monthTransactions
                        .filter((t) => t.cardId === card.id && (t.category as any)?.type === 'EXPENSE')
                        .reduce((sum, t) => sum + Number(t.amount), 0)
                } else {
                    calculatedBalance = await this.statsRepository.getAccountBalance(userId, card.id)
                }

                return {
                    ...card,
                    spentAmount,
                    calculatedBalance,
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
}
