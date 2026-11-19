import { Prisma, SavingsGoal, Card } from '@prisma/client'

export type SavingsWithCard = SavingsGoal & {
    card: Card | null
    pluggyInvestments?: { id: string; name: string }[]
    goalAllocations?: { goalId: string; amount: Prisma.Decimal; goal: { id: string; name: string } }[]
    investmentAllocations?: { amount: Prisma.Decimal; investment: { id: string; name: string } }[]
    sources?: { id: string; name: string; amount: Prisma.Decimal; updatedAt: Date }[]
}

export interface ISavingsRepository {
    create(data: Prisma.SavingsGoalUncheckedCreateInput): Promise<SavingsWithCard>
    findAll(userId: string): Promise<SavingsWithCard[]>
    findAllForCouple(coupleUserId: string, personalUserIds: string[]): Promise<SavingsWithCard[]>
    findById(id: string): Promise<SavingsWithCard | null>
    update(id: string, data: Prisma.SavingsGoalUncheckedUpdateInput): Promise<SavingsWithCard>
    delete(id: string): Promise<SavingsGoal>
    getTotalByUserId(userId: string): Promise<number>
    reassignCard(userId: string, fromCardId: string, toCardId: string): Promise<Prisma.BatchPayload>
}
