import { PlanPeriod, addDays, startOfDay, daysInclusive, round2, toISODate } from './plan-period'
import { WeekBounds, WeekCarryOver, computeWeekLimit, sumBetween } from './week-calculator'

// Derivações da tela "Minha semana" (série diária, ritmo, projeção do mês e
// semanas do período). Tudo puro: recebe as transações que já contam no
// limite semanal (ver PlanService.weeklyVariableTransactions).

type Tx = { amount: any; date: Date | string }

export type PaceStatus = 'UNDER' | 'ON_TRACK' | 'OVER'
export type ProjectionConfidence = 'LOW' | 'MEDIUM' | 'HIGH'
export type WeekStatus = 'DONE_UNDER' | 'DONE_OVER' | 'CURRENT' | 'FUTURE'

// Abaixo de 70% do esperado (com pelo menos um dia inteiro já passado) =
// abaixo do ritmo; acima de 110% = acima do ritmo.
export const PACE_UNDER_RATIO = 0.7
export const PACE_OVER_RATIO = 1.1
// Até quantos dias decorridos a projeção ainda pesa o plano (w = dias / 14).
export const PROJECTION_RAMP_DAYS = 14
export const PROJECTION_MIN_DAYS = 5
export const PROJECTION_BAND = 0.15

// Gasto de cada dia da semana; dias depois de `reference` são futuros (0).
export function dailySpend(transactions: Tx[], week: WeekBounds, reference: Date): Array<{ date: string; spent: number; isFuture: boolean }> {
    const days: Array<{ date: string; spent: number; isFuture: boolean }> = []
    const ref = startOfDay(reference).getTime()
    for (let day = week.start; day.getTime() <= week.end.getTime(); day = addDays(day, 1)) {
        const isFuture = day.getTime() > ref
        days.push({ date: toISODate(day), spent: isFuture ? 0 : round2(sumBetween(transactions, day, day)), isFuture })
    }
    return days
}

// Ritmo da semana: gasto até hoje × o que o limite "esperaria" até hoje.
export function weekPace(params: { limit: number; spentThisWeek: number; week: WeekBounds; reference: Date }): {
    idealPerDay: number
    expectedSpentToDate: number
    paceStatus: PaceStatus
} {
    const weekDays = daysInclusive(params.week.start, params.week.end)
    const elapsed = Math.min(weekDays, Math.max(1, daysInclusive(params.week.start, params.reference)))
    const idealPerDay = weekDays > 0 ? params.limit / weekDays : 0
    const expected = idealPerDay * elapsed
    const spent = params.spentThisWeek

    let paceStatus: PaceStatus = 'ON_TRACK'
    if (expected <= 0) paceStatus = spent > 0 ? 'OVER' : 'ON_TRACK'
    else if (spent > expected * PACE_OVER_RATIO) paceStatus = 'OVER'
    // "Já passou ≥ 1 dia": hoje não é o primeiro dia da semana.
    else if (elapsed >= 2 && spent < expected * PACE_UNDER_RATIO) paceStatus = 'UNDER'

    return { idealPerDay: round2(idealPerDay), expectedSpentToDate: round2(expected), paceStatus }
}

export interface MonthProjection {
    projectedVariableSpend: number
    projectedDiff: number
    confidence: ProjectionConfidence
    series: Array<{ date: string; cumulativeSpent: number | null; projected: number | null; projectedLow: number | null; projectedHigh: number | null }>
}

// Projeção do variável no fim do período. Cedo no mês o ritmo real é ruído
// (um dia sem gasto viraria "sobra tudo"), então ele é misturado ao ritmo do
// plano: ritmo = w × real + (1 − w) × plano, com w = min(1, dias / 14). A faixa
// de incerteza (±15% no começo, ±7,5% a partir de 14 dias) vale só sobre o
// que ainda vai ser gasto, não sobre o que já foi.
export function projectMonth(params: { transactions: Tx[]; period: PlanPeriod; reference: Date; variablePlanned: number }): MonthProjection {
    const { period, reference, variablePlanned } = params
    const totalDays = daysInclusive(period.start, period.end)
    const elapsed = Math.min(totalDays, Math.max(1, daysInclusive(period.start, reference)))
    const spentToDate = round2(sumBetween(params.transactions, period.start, reference))

    const w = Math.min(1, elapsed / PROJECTION_RAMP_DAYS)
    const realRate = spentToDate / elapsed
    const planRate = totalDays > 0 ? variablePlanned / totalDays : 0
    const rate = w * realRate + (1 - w) * planRate
    const band = PROJECTION_BAND * (1 - w / 2)

    const projectedVariableSpend = round2(spentToDate + rate * (totalDays - elapsed))
    const confidence: ProjectionConfidence = elapsed < PROJECTION_MIN_DAYS || spentToDate <= 0 ? 'LOW' : elapsed >= PROJECTION_RAMP_DAYS ? 'HIGH' : 'MEDIUM'

    const series: MonthProjection['series'] = []
    let cumulative = 0
    const start = startOfDay(period.start)
    for (let i = 0; i < totalDays; i++) {
        const day = addDays(start, i)
        const dayNumber = i + 1
        if (dayNumber <= elapsed) cumulative += sumBetween(params.transactions, day, day)
        const isPast = dayNumber <= elapsed
        const isProjected = dayNumber >= elapsed
        const ahead = rate * (dayNumber - elapsed)
        series.push({
            date: toISODate(day),
            cumulativeSpent: isPast ? round2(cumulative) : null,
            projected: isProjected ? round2(spentToDate + ahead) : null,
            projectedLow: isProjected ? round2(spentToDate + ahead * (1 - band)) : null,
            projectedHigh: isProjected ? round2(spentToDate + ahead * (1 + band)) : null,
        })
    }

    return { projectedVariableSpend, projectedDiff: round2(variablePlanned - projectedVariableSpend), confidence, series }
}

// Todas as semanas do período, com o limite que cada uma teve (ou terá) no
// seu início. Passadas e atual: mesma fórmula do limite, com o gasto real até
// a véspera. Futuras: o que ainda resta (planejado − gasto até hoje)
// distribuído igualmente pelos dias que faltam depois de hoje (WEEK: o mesmo
// limite fixo das outras semanas).
export function periodWeeksOverview(params: {
    weeks: WeekBounds[]
    period: PlanPeriod
    variablePlanned: number
    transactions: Tx[]
    reference: Date
    carryOver?: WeekCarryOver
}): Array<{ index: number; weekStart: string; weekEnd: string; limit: number; spent: number | null; status: WeekStatus }> {
    const { weeks, period, variablePlanned, transactions, carryOver } = params
    const ref = startOfDay(params.reference)
    const spentToDate = sumBetween(transactions, period.start, ref)
    const daysAfterToday = daysInclusive(ref, period.end) - 1
    const futurePerDay = daysAfterToday > 0 ? Math.max(0, variablePlanned - spentToDate) / daysAfterToday : 0

    return weeks.map((week, index) => {
        const base = { index: index + 1, weekStart: toISODate(week.start), weekEnd: toISODate(week.end) }
        if (week.start.getTime() > ref.getTime()) {
            const limit =
                carryOver === 'WEEK'
                    ? computeWeekLimit({ variablePlanned, variableSpentBeforeWeek: 0, week, period, carryOver })
                    : round2(futurePerDay * daysInclusive(week.start, week.end))
            return { ...base, limit, spent: null, status: 'FUTURE' as const }
        }
        const before = sumBetween(transactions, period.start, addDays(week.start, -1))
        const limit = computeWeekLimit({ variablePlanned, variableSpentBeforeWeek: before, week, period, carryOver })
        const isCurrent = ref.getTime() <= week.end.getTime()
        const spent = round2(sumBetween(transactions, week.start, isCurrent ? ref : week.end))
        const status: WeekStatus = isCurrent ? 'CURRENT' : spent > limit ? 'DONE_OVER' : 'DONE_UNDER'
        return { ...base, limit, spent, status }
    })
}

export interface CategorySpendRow {
    categoryId: string | null
    name: string
    color: string | null
    icon: string | null
    spentThisWeek: number
    transactionCount: number
    plannedVariable: number | null
    spentInPeriod: number
}

// Para onde foi o gasto da semana, por categoria (maior primeiro). Sem
// categoria vira uma linha com categoryId null.
export function categoryBreakdown(params: {
    weekTransactions: Array<Tx & { categoryId?: string | null }>
    periodTransactions: Array<Tx & { categoryId?: string | null }>
    categories: Map<string, { name: string; color: string | null; icon: string | null }>
    plannedByCategory: Map<string, number> | null
}): CategorySpendRow[] {
    const key = (id: string | null | undefined) => id ?? '__none__'
    const rows = new Map<string, CategorySpendRow>()
    for (const t of params.weekTransactions) {
        const id = t.categoryId ?? null
        let row = rows.get(key(id))
        if (!row) {
            const info = id ? params.categories.get(id) : undefined
            const planned = id ? params.plannedByCategory?.get(id) : undefined
            row = {
                categoryId: id,
                name: id ? (info?.name ?? 'Categoria') : 'Sem categoria',
                color: info?.color ?? null,
                icon: info?.icon ?? null,
                spentThisWeek: 0,
                transactionCount: 0,
                plannedVariable: planned && planned > 0 ? round2(planned) : null,
                spentInPeriod: 0,
            }
            rows.set(key(id), row)
        }
        row.spentThisWeek += Number(t.amount)
        row.transactionCount++
    }
    for (const t of params.periodTransactions) {
        const row = rows.get(key(t.categoryId))
        if (row) row.spentInPeriod += Number(t.amount)
    }
    return [...rows.values()]
        .map((r) => ({ ...r, spentThisWeek: round2(r.spentThisWeek), spentInPeriod: round2(r.spentInPeriod) }))
        .sort((a, b) => b.spentThisWeek - a.spentThisWeek)
}
