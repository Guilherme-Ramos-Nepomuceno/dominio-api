import { Prisma, Card, SavingsGoal } from '@prisma/client'

export type CardWithSavings = Card & { savings: SavingsGoal[] }

export interface ICardRepository {
    create(data: Prisma.CardUncheckedCreateInput): Promise<Card>
    findAll(userId: string): Promise<CardWithSavings[]>
    findById(id: string): Promise<CardWithSavings | null>
    update(id: string, data: Prisma.CardUncheckedUpdateInput): Promise<Card>
    delete(id: string): Promise<Card>
}
