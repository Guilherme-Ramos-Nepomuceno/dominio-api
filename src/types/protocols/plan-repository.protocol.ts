import { Prisma, MonthPlan, MonthPlanCategory } from '@prisma/client'

export type MonthPlanWithCategories = MonthPlan & { categories: MonthPlanCategory[] }

export interface IPlanRepository {
    findPlan(userId: string, year: number, month: number): Promise<MonthPlanWithCategories | null>
    countPlans(userId: string): Promise<number>
    createPlan(
        data: Prisma.MonthPlanUncheckedCreateInput,
        categories: Array<{ categoryId: string; plannedVariable: number }>,
    ): Promise<MonthPlanWithCategories>
    updatePlan(id: string, data: Prisma.MonthPlanUncheckedUpdateInput): Promise<MonthPlan>
    upsertPlanCategories(planId: string, entries: Array<{ categoryId: string; plannedVariable: number }>): Promise<void>
    // Grava originalPlannedVariable = plannedVariable onde ainda está nulo.
    fillOriginalPlannedVariable(planId: string): Promise<void>
}
