import { Prisma, Goal } from '@prisma/client'

export interface IGoalRepository {
    create(data: Prisma.GoalUncheckedCreateInput): Promise<Goal>
    findAll(userId: string): Promise<Goal[]>
    findById(id: string): Promise<Goal | null>
    update(id: string, data: Prisma.GoalUncheckedUpdateInput): Promise<Goal>
    delete(id: string): Promise<Goal>
}
