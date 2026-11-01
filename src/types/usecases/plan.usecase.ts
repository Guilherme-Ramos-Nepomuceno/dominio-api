import { CommittedItem } from '../../utils/plan-calculator'
import { WishDTO } from './wish.usecase'

export type PlanStatusDTO = 'NONE' | 'DRAFT' | 'CONFIRMED' | 'CLOSED'
export type GroupKindDTO = 'ESSENTIALS' | 'LIFESTYLE' | 'WISHES' | 'FUTURE'

export interface PlanCategoryDTO {
    categoryId: string
    name: string
    color: string
    icon: string | null
    committed: number
    committedItems: CommittedItem[]
    plannedVariable: number
    originalPlannedVariable: number | null
    spent: number
    spentVariable: number
    average3m: number
}

export interface PlanGroupDTO {
    id: string
    name: string
    kind: GroupKindDTO
    order: number
    countsInWeeklyLimit: boolean
    committed: number
    plannedVariable: number
    planned: number
    spent: number
    categories: PlanCategoryDTO[]
}

export type PlanWishDTO = WishDTO & { fits: boolean; missing: number }

export interface PlanDTO {
    year: number
    month: number
    periodStart: string // YYYY-MM-DD
    periodEnd: string // YYYY-MM-DD (inclusivo)
    status: PlanStatusDTO
    budgetAmount: number | null
    budgetSource: 'INCOME' | 'MANUAL'
    suggestedBudget: number
    weeklyLimitEnabled: boolean
    groups: PlanGroupDTO[]
    uncategorized: { spent: number }
    freeMargin: number
    wishes: PlanWishDTO[]
    wishesPlanned: number
    leftover: number
}

export interface UpdatePlanDTO {
    budgetAmount?: number | null
    budgetSource?: 'INCOME' | 'MANUAL'
    weeklyLimitEnabled?: boolean
    categories?: Array<{ categoryId: string; plannedVariable: number }>
}

export interface IPlanUseCase {
    getPlan(userId: string, year: number, month: number, now?: Date): Promise<PlanDTO>
    updatePlan(userId: string, year: number, month: number, data: UpdatePlanDTO, now?: Date): Promise<PlanDTO>
    confirmPlan(userId: string, year: number, month: number, now?: Date): Promise<PlanDTO>
}
