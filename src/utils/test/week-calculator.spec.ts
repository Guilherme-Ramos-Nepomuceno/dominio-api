import { describe, it, expect } from 'vitest'
import { listPeriodWeeks, findWeek, computeWeekLimit, evaluateCompletedWeeks, sumBetween } from '../week-calculator'
import { getPlanPeriod, toISODate, daysInclusive } from '../plan-period'

const fmt = (weeks: Array<{ start: Date; end: Date }>) => weeks.map((w) => `${toISODate(w.start)}..${toISODate(w.end)}`)

describe('listPeriodWeeks', () => {
    it('novembro/2026 (começa num domingo) = semanas de 7/7/7/9 dias — a sobra de 2 dias entra na última', () => {
        const weeks = listPeriodWeeks(getPlanPeriod(2026, 11, 1), 0)
        expect(weeks.map((w) => daysInclusive(w.start, w.end))).toEqual([7, 7, 7, 9])
        expect(fmt(weeks)).toEqual(['2026-11-01..2026-11-07', '2026-11-08..2026-11-14', '2026-11-15..2026-11-21', '2026-11-22..2026-11-30'])
    })

    it('semana quebrada no início: período começando numa quinta tem primeira semana curta', () => {
        // 05/11/2026 é quinta; semana começando no domingo.
        const weeks = listPeriodWeeks(getPlanPeriod(2026, 11, 5), 0)
        expect(fmt(weeks)[0]).toBe('2026-11-05..2026-11-07')
        expect(toISODate(weeks[weeks.length - 1].end)).toBe('2026-12-04')
    })

    it('respeita o primeiro dia da semana (segunda = 1)', () => {
        const weeks = listPeriodWeeks(getPlanPeriod(2026, 11, 1), 1)
        expect(fmt(weeks).slice(0, 2)).toEqual(['2026-11-01..2026-11-01', '2026-11-02..2026-11-08'])
    })

    it('cobre o período inteiro sem buracos (virada de mês com início no dia 5)', () => {
        const period = getPlanPeriod(2026, 12, 5)
        const weeks = listPeriodWeeks(period, 0)
        const total = weeks.reduce((sum, w) => sum + daysInclusive(w.start, w.end), 0)
        expect(total).toBe(daysInclusive(period.start, period.end))
        expect(toISODate(findWeek(weeks, new Date(2027, 0, 3)).end)).toBe('2027-01-04')
    })
})

describe('computeWeekLimit — exemplo do PRD', () => {
    it('R$ 2.000 em 30 dias, gastos de 600/380/400 → 466,67 / 426,09 / 446,25 / 620', () => {
        const period = getPlanPeriod(2026, 11, 1)
        const weeks = listPeriodWeeks(period, 0)
        const spentBefore = [0, 600, 980, 1380]
        const limits = weeks.map((week, i) => computeWeekLimit({ variablePlanned: 2000, variableSpentBeforeWeek: spentBefore[i], week, period }))
        expect(limits).toEqual([466.67, 426.09, 446.25, 620])
    })

    it('estourou o planejado: limite não fica negativo', () => {
        const period = getPlanPeriod(2026, 11, 1)
        const week = listPeriodWeeks(period, 0)[2]
        expect(computeWeekLimit({ variablePlanned: 1000, variableSpentBeforeWeek: 1500, week, period })).toBe(0)
    })

    it('WEEK: limite fixo por semana, o gasto das anteriores não mexe nele', () => {
        const period = getPlanPeriod(2026, 11, 1)
        const weeks = listPeriodWeeks(period, 0)
        const spentBefore = [0, 600, 980, 1380]
        const limits = weeks.map((week, i) => computeWeekLimit({ variablePlanned: 2000, variableSpentBeforeWeek: spentBefore[i], week, period, carryOver: 'WEEK' }))
        // 2000 / 30 dias × 7 (e × 9 na última).
        expect(limits).toEqual([466.67, 466.67, 466.67, 600])
    })
})

describe('evaluateCompletedWeeks / sumBetween', () => {
    const period = getPlanPeriod(2026, 11, 1)
    const weeks = listPeriodWeeks(period, 0)
    const txs = [
        { amount: 600, date: new Date(2026, 10, 3, 12) },
        { amount: 380, date: new Date(2026, 10, 10, 12) },
        { amount: 500, date: new Date(2026, 10, 16, 12) },
    ]

    it('soma por intervalo inclusivo', () => {
        expect(sumBetween(txs, new Date(2026, 10, 1), new Date(2026, 10, 10))).toBe(980)
        expect(sumBetween(txs, new Date(2026, 10, 11), null)).toBe(500)
    })

    it('avalia só as semanas completas antes da atual, da mais recente pra mais antiga', () => {
        const result = evaluateCompletedWeeks({ weeks, period, variablePlanned: 2000, transactions: txs, untilWeekStart: weeks[2].start })
        expect(result.map((r) => [r.limit, r.spent])).toEqual([
            [426.09, 380],
            [466.67, 600],
        ])
    })
})
