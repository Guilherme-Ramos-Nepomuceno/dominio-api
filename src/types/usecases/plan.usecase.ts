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

export interface WeekDisabledDTO {
    enabled: false
    weekStart: string
    weekEnd: string
}

export interface WeekDTO {
    enabled: true
    weekStart: string // YYYY-MM-DD
    weekEnd: string // YYYY-MM-DD (inclusivo)
    limit: number
    spentThisWeek: number
    available: number
    perDayRemaining: number
    daysLeftInWeek: number
    variablePlanned: number
    variableSpentBeforeWeek: number
    // projectedDiff > 0 = sobra prevista no fim do período.
    monthPace: { projectedVariableSpend: number; projectedDiff: number }
    streak: number
    hasPlan: boolean
    transactions: Array<{ id: string; description: string; amount: number; date: string; categoryId: string | null }>
}

export interface ClosingSummaryDTO {
    budgetAmount: number
    // Σ planejado dos grupos (comprometido + variável, e os desejos).
    plannedTotal: number
    // Despesas do período até hoje (inclui sem categoria).
    spentTotal: number
    // spentTotal / plannedTotal × 100 (100 = exatamente o planejado; 0 sem planejado).
    adherencePct: number
    // budgetAmount − spentTotal.
    leftover: number
}

export interface CloseWishDecisionDTO {
    wishId: string
    decision: 'NEXT_MONTH' | 'GOAL' | 'REMOVE'
}

export interface ClosePlanDTO {
    wishDecisions: CloseWishDecisionDTO[]
    leftover?: { destination: 'GOAL' | 'SAVINGS'; id: string; amount: number }
}

export interface IPlanUseCase {
    getPlan(userId: string, year: number, month: number, now?: Date): Promise<PlanDTO>
    updatePlan(userId: string, year: number, month: number, data: UpdatePlanDTO, now?: Date): Promise<PlanDTO>
    confirmPlan(userId: string, year: number, month: number, now?: Date): Promise<PlanDTO>
    getWeek(userId: string, year: number, month: number, date?: string, now?: Date): Promise<WeekDTO | WeekDisabledDTO>
    getClosingSummary(userId: string, year: number, month: number, now?: Date): Promise<{ summary: ClosingSummaryDTO; pendingWishes: WishDTO[] }>
    closePlan(userId: string, year: number, month: number, data: ClosePlanDTO, now?: Date): Promise<PlanDTO & { summary: ClosingSummaryDTO }>
}
