import { Prisma, Goal } from '@prisma/client'

// Objetivo com as alocações de reserva que ele recebe (nome da reserva junto).
export type GoalWithAllocations = Goal & {
    allocations: { savingsGoalId: string; amount: Prisma.Decimal; savingsGoal: { id: string; name: string } }[]
}

export interface IGoalRepository {
    create(data: Prisma.GoalUncheckedCreateInput): Promise<Goal>
    findAll(userId: string): Promise<GoalWithAllocations[]>
    findById(id: string): Promise<GoalWithAllocations | null>
    update(id: string, data: Prisma.GoalUncheckedUpdateInput): Promise<Goal>
    delete(id: string): Promise<Goal>
    // Soma do que outros objetivos já tiram desta reserva (exclui o objetivo atual).
    sumAllocatedFromSavings(savingsGoalId: string, excludeGoalId: string): Promise<number>
    upsertAllocation(goalId: string, savingsGoalId: string, amount: number): Promise<void>
    deleteAllocation(goalId: string, savingsGoalId: string): Promise<void>
}
