import { Prisma, SavingsGoal, Card } from '@prisma/client'

export type SavingsWithCard = SavingsGoal & { card: Card }

export interface ISavingsRepository {
    create(data: Prisma.SavingsGoalUncheckedCreateInput): Promise<SavingsWithCard>
    findAll(userId: string): Promise<SavingsWithCard[]>
    findById(id: string): Promise<SavingsWithCard | null>
    update(id: string, data: Prisma.SavingsGoalUncheckedUpdateInput): Promise<SavingsWithCard>
    delete(id: string): Promise<SavingsGoal>
    getTotalByUserId(userId: string): Promise<number>
}
