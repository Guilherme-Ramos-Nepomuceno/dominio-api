import { PlanPeriod, addDays, startOfDay, daysInclusive, round2 } from './plan-period'

// Semanas do "mês" financeiro: começam no dia configurado (Setting.
// firstDayOfWeek, 0 = domingo) e são recortadas ao período do plano — a
// primeira pode ser curta. Uma sobra de até TAIL_MERGE_MAX_DAYS dias no fim
// do período é juntada à semana anterior (ex: novembro/2026 começando no
// domingo dia 1 = semanas de 7/7/7/9 dias), pra não existir uma "semana" de
// 1–3 dias com um limite minúsculo e sem tempo de reagir.
export const TAIL_MERGE_MAX_DAYS = 3

export interface WeekBounds {
    // Meia-noite local do primeiro e do último dia (inclusivo).
    start: Date
    end: Date
}

export function listPeriodWeeks(period: PlanPeriod, firstDayOfWeek: number): WeekBounds[] {
    const weeks: WeekBounds[] = []
    const lastDay = startOfDay(period.end)
    let cursor = startOfDay(period.start)

    while (cursor.getTime() <= lastDay.getTime()) {
        const offset = (cursor.getDay() - firstDayOfWeek + 7) % 7
        const naturalEnd = addDays(addDays(cursor, -offset), 6)
        const end = naturalEnd.getTime() < lastDay.getTime() ? naturalEnd : lastDay
        weeks.push({ start: cursor, end })
        cursor = addDays(end, 1)
    }

    if (weeks.length > 1) {
        const tail = weeks[weeks.length - 1]
        if (daysInclusive(tail.start, tail.end) <= TAIL_MERGE_MAX_DAYS) {
            weeks.pop()
            weeks[weeks.length - 1] = { start: weeks[weeks.length - 1].start, end: tail.end }
        }
    }
    return weeks
}

export function findWeek(weeks: WeekBounds[], date: Date): WeekBounds {
    const day = startOfDay(date).getTime()
    return weeks.find((w) => day >= w.start.getTime() && day <= w.end.getTime()) ?? weeks[weeks.length - 1]
}

export type WeekCarryOver = 'MONTH' | 'WEEK'

// Limite da semana.
// MONTH (padrão): o variável que ainda resta no período, dividido igualmente
// pelos dias que faltam (a partir do início da semana), vezes os dias da
// semana. Gastou demais antes → limite menor; gastou pouco → maior.
// WEEK: o planejado do período por dia, vezes os dias da semana — a sobra ou
// o excesso de uma semana fica nela e não mexe nas próximas.
export function computeWeekLimit(params: {
    variablePlanned: number
    variableSpentBeforeWeek: number
    week: WeekBounds
    period: PlanPeriod
    carryOver?: WeekCarryOver
}): number {
    const weekDays = daysInclusive(params.week.start, params.week.end)
    if (params.carryOver === 'WEEK') {
        const periodDays = daysInclusive(params.period.start, params.period.end)
        return periodDays > 0 ? Math.max(0, round2((params.variablePlanned / periodDays) * weekDays)) : 0
    }
    const remainingDays = daysInclusive(params.week.start, params.period.end)
    if (remainingDays <= 0) return 0
    const limit = ((params.variablePlanned - params.variableSpentBeforeWeek) / remainingDays) * weekDays
    return Math.max(0, round2(limit))
}

// Soma dos valores das transações com data em [from, to] (to inclusivo até o
// fim do dia).
export function sumBetween(transactions: Array<{ amount: any; date: Date | string }>, from: Date | null, to: Date | null): number {
    const fromMs = from ? startOfDay(from).getTime() : -Infinity
    const toMs = to ? addDays(startOfDay(to), 1).getTime() - 1 : Infinity
    return transactions.reduce((sum, t) => {
        const time = new Date(t.date).getTime()
        return time >= fromMs && time <= toMs ? sum + Number(t.amount) : sum
    }, 0)
}

// Limite e gasto de cada semana JÁ COMPLETA de um período (antes de
// `untilWeekStart`, ou todas), da mais recente pra mais antiga.
export function evaluateCompletedWeeks(params: {
    weeks: WeekBounds[]
    period: PlanPeriod
    variablePlanned: number
    transactions: Array<{ amount: any; date: Date | string }>
    untilWeekStart?: Date
    carryOver?: WeekCarryOver
}): Array<{ week: WeekBounds; limit: number; spent: number }> {
    const result: Array<{ week: WeekBounds; limit: number; spent: number }> = []
    for (const week of params.weeks) {
        if (params.untilWeekStart && week.start.getTime() >= startOfDay(params.untilWeekStart).getTime()) break
        const before = sumBetween(params.transactions, params.period.start, addDays(week.start, -1))
        const limit = computeWeekLimit({ variablePlanned: params.variablePlanned, variableSpentBeforeWeek: before, week, period: params.period, carryOver: params.carryOver })
        const spent = round2(sumBetween(params.transactions, week.start, week.end))
        result.push({ week, limit, spent })
    }
    return result.reverse()
}
