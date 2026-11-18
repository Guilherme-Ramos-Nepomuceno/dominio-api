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
    spentItems: Array<{ transactionId: string; description: string; amount: number; date: string; status: string }>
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
    // Renda do período: recebida, pendente a receber e pendente atrasada.
    income: { received: number; pendingAhead: number; pendingLate: number }
    // Sobras de semana guardadas no período: para os desejos (já somadas na
    // margem livre) e para objetivos/reservas.
    savedFromWeeks: { toWishes: number; toGoals: number }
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

export interface WeekSaveDTO {
    amount: number
    destination: 'GOAL' | 'SAVINGS' | 'WISH'
    targetName: string | null
}

export interface SaveWeekLeftoverDTO {
    destination: 'GOAL' | 'SAVINGS' | 'WISH'
    // Objetivo ou reserva (obrigatório para GOAL/SAVINGS).
    id?: string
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
    // projectedDiff > 0 = sobra prevista no fim do período. A projeção mistura
    // o ritmo real com o do plano (cedo no mês pesa o plano); confidence LOW =
    // ainda cedo (< 5 dias) ou nenhum gasto variável — não vale exibir número.
    monthPace: { projectedVariableSpend: number; projectedDiff: number; confidence: 'LOW' | 'MEDIUM' | 'HIGH' }
    streak: number
    hasPlan: boolean
    transactions: Array<{ id: string; description: string; amount: number; date: string; categoryId: string | null }>
    // Cada dia da semana atual (gasto variável que conta no limite).
    days: Array<{ date: string; spent: number; isFuture: boolean }>
    // limit / dias da semana.
    idealPerDay: number
    // idealPerDay × dias decorridos da semana (incluindo hoje).
    expectedSpentToDate: number
    // Gasto da semana × esperado: OVER > 110%, UNDER < 70% (depois do 1º dia).
    paceStatus: 'UNDER' | 'ON_TRACK' | 'OVER'
    // Um ponto por dia do período: real até hoje, projeção de hoje até o fim.
    monthSeries: Array<{ date: string; cumulativeSpent: number | null; projected: number | null; projectedLow: number | null; projectedHigh: number | null }>
    // Todas as semanas do período; futuras com o limite previsto se o resto seguir o plano.
    weeks: Array<{ index: number; weekStart: string; weekEnd: string; limit: number; spent: number | null; status: 'DONE_UNDER' | 'DONE_OVER' | 'CURRENT' | 'FUTURE' }>
    // Para onde vai a sobra/excesso de cada semana (Setting.weekCarryOver).
    carryOver: 'MONTH' | 'WEEK'
    // Gasto da semana por categoria (maior primeiro); sem categoria = categoryId null.
    categories: Array<{
        categoryId: string | null
        name: string
        color: string | null
        icon: string | null
        spentThisWeek: number
        transactionCount: number
        plannedVariable: number | null
        spentInPeriod: number
    }>
    // Semana anterior (pode ser a última do período anterior). hasPlan =
    // aquela semana tinha plano salvo (sem plano o limite vem da meta mensal).
    lastWeek: { spent: number; limit: number; hasPlan: boolean } | null
    // Sobra desta semana já guardada (conta como gasta no limite da semana).
    savedThisWeek: WeekSaveDTO | null
}

export type WinKindDTO =
    | 'DAYS_UNDER'
    | 'CATEGORY_BELOW_AVG'
    | 'LOGGING_STREAK'
    | 'INBOX_ZERO'
    | 'WISH_NOW_FITS'
    | 'WEEK_UNDER'
    | 'WEEKS_STREAK'
    | 'PLAN_CONFIRMED'
    | 'GROUP_UNDER'
    | 'WISH_BOUGHT_IN_PLAN'

export interface WinDTO {
    id: string
    kind: WinKindDTO
    title: string
    detail: string | null
    value: number | null
    priority: number // menor = mais importante
}

// GET /plans/:year/:month/wins — reforço positivo das telas semana e plano.
export interface WinsDTO {
    week: {
        // Vazio com o limite semanal desligado.
        dayStatus: Array<{ date: string; status: 'UNDER' | 'OVER' | 'NO_SPEND' | 'FUTURE' }>
        wins: WinDTO[]
        recovery: { perDayToRecover: number; untilDate: string } | null
        weekClosed: { closedUnder: boolean; leftover: number; saved: WeekSaveDTO | null } | null
    }
    month: {
        wins: WinDTO[]
        groupStatus: Array<{ groupId: string; status: 'UNDER' | 'ON_TRACK' | 'OVER'; remaining: number }>
        savingsVsAverage: Array<{ categoryId: string; name: string; saved: number }>
        wishProgress: Array<{ wishId: string; name: string; pct: number; sourceCategoryName: string | null }>
        wishesBoughtWithinPlan: number
        // Ids dos desejos do período comprados sem sair do plano (rótulo na lista).
        wishesBoughtWithinPlanIds: string[]
        wishesBoughtThisYear: number
        // Variável planejado do grupo − o do mês anterior (só com os dois planos salvos).
        vsLastMonth: Array<{ groupId: string; plannedDiff: number }>
    }
}

export interface ClosingSummaryDTO {
    budgetAmount: number
    // Σ planejado dos grupos (comprometido + variável, e os desejos).
    plannedTotal: number
    // Despesas do período até hoje (inclui sem categoria).
    spentTotal: number
    // spentTotal / plannedTotal × 100 (100 = exatamente o planejado; 0 sem planejado).
    adherencePct: number
    // Sobras de semana já guardadas em objetivos/reservas no período.
    savedFromWeeks: number
    // budgetAmount − spentTotal − savedFromWeeks.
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
    getWins(userId: string, year: number, month: number, date?: string, now?: Date): Promise<WinsDTO>
    getClosingSummary(userId: string, year: number, month: number, now?: Date): Promise<{ summary: ClosingSummaryDTO; pendingWishes: WishDTO[] }>
    closePlan(userId: string, year: number, month: number, data: ClosePlanDTO, now?: Date): Promise<PlanDTO & { summary: ClosingSummaryDTO }>
    saveWeekLeftover(userId: string, year: number, month: number, data: SaveWeekLeftoverDTO, now?: Date): Promise<WeekSaveDTO>
}
