import { describe, it, expect } from 'vitest'
import { dailySpend, weekPace, projectMonth, periodWeeksOverview, categoryBreakdown } from '../week-insights'
import { listPeriodWeeks } from '../week-calculator'
import { getPlanPeriod } from '../plan-period'

// Novembro/2026: 30 dias, semanas (domingo) de 7/7/7/9.
const period = getPlanPeriod(2026, 11, 1)
const weeks = listPeriodWeeks(period, 0)
const at = (day: number, amount: number, categoryId: string | null = 'c-mercado') => ({ amount, date: new Date(2026, 10, day, 12), categoryId })

describe('dailySpend', () => {
    it('um item por dia da semana; dias depois de hoje são futuros e zerados', () => {
        const txs = [at(8, 30), at(8, 20), at(10, 45.5), at(12, 99)]
        const days = dailySpend(txs, weeks[1], new Date(2026, 10, 10))
        expect(days).toHaveLength(7)
        expect(days.map((d) => d.date)).toEqual(['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14'])
        expect(days.map((d) => d.spent)).toEqual([50, 0, 45.5, 0, 0, 0, 0])
        expect(days.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true])
    })
})

describe('weekPace', () => {
    const week = weeks[1] // 7 dias, limite 700 → 100/dia
    it('ideal por dia e esperado até hoje (incluindo hoje)', () => {
        const r = weekPace({ limit: 700, spentThisWeek: 300, week, reference: new Date(2026, 10, 10) })
        expect(r.idealPerDay).toBe(100)
        expect(r.expectedSpentToDate).toBe(300)
        expect(r.paceStatus).toBe('ON_TRACK')
    })
    it('acima de 110% do esperado = OVER; abaixo de 70% = UNDER', () => {
        expect(weekPace({ limit: 700, spentThisWeek: 331, week, reference: new Date(2026, 10, 10) }).paceStatus).toBe('OVER')
        expect(weekPace({ limit: 700, spentThisWeek: 209, week, reference: new Date(2026, 10, 10) }).paceStatus).toBe('UNDER')
    })
    it('no primeiro dia da semana ainda não dá para estar "abaixo do ritmo"', () => {
        expect(weekPace({ limit: 700, spentThisWeek: 0, week, reference: new Date(2026, 10, 8) }).paceStatus).toBe('ON_TRACK')
        expect(weekPace({ limit: 700, spentThisWeek: 0, week, reference: new Date(2026, 10, 9) }).paceStatus).toBe('UNDER')
    })
    it('limite zerado: qualquer gasto é OVER', () => {
        expect(weekPace({ limit: 0, spentThisWeek: 10, week, reference: new Date(2026, 10, 10) }).paceStatus).toBe('OVER')
    })
})

describe('projectMonth', () => {
    it('R$ 0 gastos no dia 2: não promete "sobra = tudo" — fica perto do plano, confiança LOW', () => {
        const r = projectMonth({ transactions: [], period, reference: new Date(2026, 10, 2), variablePlanned: 2000 })
        // w = 2/14: ritmo = 6/7 × 66,67 → 57,14/dia nos 28 dias restantes.
        expect(r.projectedVariableSpend).toBe(1600)
        expect(r.projectedDiff).toBe(400)
        expect(r.projectedDiff).toBeLessThan(2000)
        expect(r.confidence).toBe('LOW')
    })

    it('a partir de 14 dias vale só o ritmo real; confiança HIGH', () => {
        const txs = [at(3, 600), at(10, 380), at(16, 350), at(17, 50), at(23, 100)]
        const r = projectMonth({ transactions: txs, period, reference: new Date(2026, 10, 25), variablePlanned: 2000 })
        expect(r.projectedVariableSpend).toBe(1776)
        expect(r.projectedDiff).toBe(224)
        expect(r.confidence).toBe('HIGH')
    })

    it('entre 5 e 13 dias com gasto = MEDIUM', () => {
        const r = projectMonth({ transactions: [at(3, 300)], period, reference: new Date(2026, 10, 7), variablePlanned: 2000 })
        expect(r.confidence).toBe('MEDIUM')
        // w = 0,5: ritmo = 0,5 × 300/7 + 0,5 × 2000/30
        const rate = 0.5 * (300 / 7) + 0.5 * (2000 / 30)
        expect(r.projectedVariableSpend).toBeCloseTo(300 + rate * 23, 2)
    })

    it('série: real até hoje (null depois), projeção de hoje ao fim com faixa', () => {
        const txs = [at(1, 100), at(3, 50), at(9, 999)] // dia 9 é futuro: não entra
        const r = projectMonth({ transactions: txs, period, reference: new Date(2026, 10, 7), variablePlanned: 2000 })
        expect(r.series).toHaveLength(30)
        expect(r.series[0]).toMatchObject({ date: '2026-11-01', cumulativeSpent: 100, projected: null })
        expect(r.series[2].cumulativeSpent).toBe(150)
        const today = r.series[6]
        expect(today).toEqual({ date: '2026-11-07', cumulativeSpent: 150, projected: 150, projectedLow: 150, projectedHigh: 150 })
        expect(r.series[7].cumulativeSpent).toBeNull()
        const last = r.series[29]
        expect(last.projected).toBe(r.projectedVariableSpend)
        expect(last.projectedLow!).toBeLessThan(last.projected!)
        expect(last.projectedHigh!).toBeGreaterThan(last.projected!)
        // Faixa = ±(15% × (1 − w/2)) sobre o que falta gastar; w = 0,5 → 11,25%.
        expect(last.projectedHigh! - last.projected!).toBeCloseTo((last.projected! - 150) * 0.1125, 1)
    })
})

describe('periodWeeksOverview — exemplo do PRD', () => {
    const txs = [at(3, 600), at(10, 380), at(16, 400)]

    it('R$ 2.000, gastos 600/380/400 → limites 466,67 / 426,09 / 446,25 / 620', () => {
        const r = periodWeeksOverview({ weeks, period, variablePlanned: 2000, transactions: txs, reference: new Date(2026, 10, 23) })
        expect(r.map((w) => w.limit)).toEqual([466.67, 426.09, 446.25, 620])
        expect(r.map((w) => w.spent)).toEqual([600, 380, 400, 0])
        expect(r.map((w) => w.status)).toEqual(['DONE_OVER', 'DONE_UNDER', 'DONE_UNDER', 'CURRENT'])
        expect(r.map((w) => [w.index, w.weekStart, w.weekEnd])[3]).toEqual([4, '2026-11-22', '2026-11-30'])
    })

    it('semanas futuras: o restante dividido pelos dias depois de hoje, sem gasto', () => {
        const r = periodWeeksOverview({ weeks, period, variablePlanned: 2000, transactions: txs, reference: new Date(2026, 10, 10) })
        expect(r.map((w) => w.status)).toEqual(['DONE_OVER', 'CURRENT', 'FUTURE', 'FUTURE'])
        expect(r[1]).toMatchObject({ limit: 426.09, spent: 380 })
        // Restante 2000 − 980 = 1020 em 20 dias (11 a 30) = 51/dia.
        expect(r[2]).toMatchObject({ limit: 357, spent: null })
        expect(r[3]).toMatchObject({ limit: 459, spent: null })
    })
})

describe('categoryBreakdown', () => {
    it('agrupa por categoria, maior gasto primeiro, sem categoria com id null', () => {
        const week = [at(8, 30, 'c-lazer'), at(9, 120, 'c-mercado'), at(9, 20, null), at(10, 15, null), at(10, 10, 'c-lazer')]
        const period = [...week, at(2, 200, 'c-mercado')]
        const rows = categoryBreakdown({
            weekTransactions: week,
            periodTransactions: period,
            categories: new Map([
                ['c-mercado', { name: 'Mercado', color: '#0a0', icon: 'cart' }],
                ['c-lazer', { name: 'Lazer', color: '#a0a', icon: null }],
            ]),
            plannedByCategory: new Map([['c-mercado', 800]]),
        })
        expect(rows.map((r) => [r.categoryId, r.spentThisWeek, r.transactionCount])).toEqual([
            ['c-mercado', 120, 1],
            ['c-lazer', 40, 2],
            [null, 35, 2],
        ])
        expect(rows[0]).toMatchObject({ name: 'Mercado', color: '#0a0', icon: 'cart', plannedVariable: 800, spentInPeriod: 320 })
        expect(rows[1].plannedVariable).toBeNull()
        expect(rows[2]).toMatchObject({ name: 'Sem categoria', color: null, plannedVariable: null })
    })
})
