import { describe, expect, it } from 'vitest'
import { getPlanPeriod } from '../plan-period'
import { isWeekSaveTransaction, savedFromWeeks, weekSaveBlocker, weekSaveTransactions } from '../week-leftover'

const november = getPlanPeriod(2026, 11, 1)
const saves = [
    { id: 's1', weekStart: '2026-11-01', weekEnd: '2026-11-07', amount: '120.50', destination: 'GOAL' as const, targetName: 'Viagem' },
    { id: 's2', weekStart: '2026-11-08', weekEnd: '2026-11-14', amount: 80, destination: 'WISH' as const },
    // Semana de outubro: fora do período.
    { id: 's0', weekStart: '2026-10-25', weekEnd: '2026-10-31', amount: 999, destination: 'SAVINGS' as const },
]

describe('weekSaveTransactions', () => {
    it('vira um gasto sem categoria ao meio-dia do último dia da semana, só no período', () => {
        const result = weekSaveTransactions(saves, november)
        expect(result).toHaveLength(2)
        expect(result[0]).toMatchObject({ id: 'week-save:s1', amount: 120.5, type: 'EXPENSE', status: 'PAID', categoryId: null })
        expect(result[0].date).toEqual(new Date(2026, 10, 7, 12))
        expect(isWeekSaveTransaction(result[0])).toBe(true)
        expect(isWeekSaveTransaction({ id: 'tx-1' })).toBe(false)
    })
})

describe('savedFromWeeks', () => {
    it('separa o que foi para os desejos do que foi para objetivos/reservas', () => {
        expect(savedFromWeeks(saves, november)).toEqual({ toWishes: 80, toGoals: 120.5 })
    })
})

describe('weekSaveBlocker', () => {
    const base = {
        planStatus: 'CONFIRMED' as const,
        weeklyLimitEnabled: true,
        today: new Date(2026, 10, 14),
        weekEnd: new Date(2026, 10, 14),
        leftover: 50,
        alreadySaved: false,
    }

    it('último dia da semana, plano confirmado e com sobra: pode', () => {
        expect(weekSaveBlocker(base)).toBeNull()
    })

    it('bloqueia antes do último dia, sem plano confirmado, repetido ou sem sobra', () => {
        expect(weekSaveBlocker({ ...base, today: new Date(2026, 10, 13) })).toMatch(/último dia/)
        expect(weekSaveBlocker({ ...base, planStatus: 'DRAFT' })).toMatch(/confirmado/)
        expect(weekSaveBlocker({ ...base, weeklyLimitEnabled: false })).toMatch(/desligado/)
        expect(weekSaveBlocker({ ...base, alreadySaved: true })).toMatch(/já foi guardada/)
        expect(weekSaveBlocker({ ...base, leftover: 0.4 })).toMatch(/Não sobrou/)
    })
})
