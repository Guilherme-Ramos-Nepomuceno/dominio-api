import { PlanPeriod, daysInclusive, parseISODate, round2, startOfDay } from './plan-period'

// Sobra da semana guardada com um toque (PRD, recompensas: destino da sobra).
//
// Para o limite semanal, o valor guardado é como um gasto no último dia da
// semana: a semana fecha exatamente no limite (continua "no azul") e a sobra
// deixa de engordar as semanas seguintes. Não é um lançamento de verdade —
// fica fora da lista de gastos, das categorias e do ritmo do mês.

export type WeekLeftoverDestination = 'GOAL' | 'SAVINGS' | 'WISH'

export interface WeekSaveLike {
    id: string
    weekStart: string
    weekEnd: string
    amount: unknown
    destination: WeekLeftoverDestination
    targetName?: string | null
}

export const WEEK_SAVE_ID_PREFIX = 'week-save:'

export function isWeekSaveTransaction(t: { id?: unknown }): boolean {
    return typeof t.id === 'string' && t.id.startsWith(WEEK_SAVE_ID_PREFIX)
}

function inPeriod(iso: string, period: PlanPeriod): Date | null {
    const day = parseISODate(iso)
    if (!day) return null
    const time = day.getTime()
    const start = startOfDay(period.start).getTime()
    return time >= start && time <= period.end.getTime() ? day : null
}

// "Gastos" virtuais das sobras guardadas cujo último dia cai no período —
// meio-dia do último dia da semana, sem categoria (o filtro do limite semanal
// já aceita sem categoria).
export function weekSaveTransactions(saves: WeekSaveLike[], period: PlanPeriod): any[] {
    const result: any[] = []
    for (const save of saves) {
        const day = inPeriod(save.weekEnd, period)
        if (!day) continue
        result.push({
            id: `${WEEK_SAVE_ID_PREFIX}${save.id}`,
            description: 'Sobra guardada',
            amount: round2(Number(save.amount)),
            type: 'EXPENSE',
            status: 'PAID',
            recurrence: 'NONE',
            parentId: null,
            installments: null,
            categoryId: null,
            category: null,
            date: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12),
        })
    }
    return result
}

// Quanto do período já foi guardado: para os desejos (aumenta a margem livre)
// e para objetivos/reservas (sai da sobra do fechamento, já foi guardado).
export function savedFromWeeks(saves: WeekSaveLike[], period: PlanPeriod): { toWishes: number; toGoals: number } {
    let toWishes = 0
    let toGoals = 0
    for (const save of saves) {
        if (!inPeriod(save.weekEnd, period)) continue
        if (save.destination === 'WISH') toWishes += Number(save.amount)
        else toGoals += Number(save.amount)
    }
    return { toWishes: round2(toWishes), toGoals: round2(toGoals) }
}

// Por que não dá para guardar agora (null = pode). A sobra só existe no
// último dia da semana, como o cartão "semana no azul".
export function weekSaveBlocker(params: {
    planStatus: 'NONE' | 'DRAFT' | 'CONFIRMED' | 'CLOSED'
    weeklyLimitEnabled: boolean
    today: Date
    weekEnd: Date
    leftover: number
    alreadySaved: boolean
}): string | null {
    if (params.planStatus !== 'CONFIRMED') return 'A sobra da semana só pode ser guardada com o plano do mês confirmado'
    if (!params.weeklyLimitEnabled) return 'O limite semanal está desligado neste plano'
    if (daysInclusive(params.today, params.weekEnd) !== 1) return 'A sobra da semana pode ser guardada no último dia da semana'
    if (params.alreadySaved) return 'A sobra desta semana já foi guardada'
    if (params.leftover < 1) return 'Não sobrou nada nesta semana'
    return null
}

export function toWeekSaveDTO(save: WeekSaveLike | undefined | null) {
    if (!save) return null
    return { amount: round2(Number(save.amount)), destination: save.destination, targetName: save.targetName ?? null }
}
