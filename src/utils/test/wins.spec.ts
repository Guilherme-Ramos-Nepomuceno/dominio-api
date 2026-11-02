import { describe, it, expect } from 'vitest'
import {
    moneyWhole,
    pickWins,
    dayStatuses,
    daysUnderWin,
    weekRecovery,
    weekClosed,
    weekUnderWin,
    weeksStreakWin,
    loggingStreak,
    loggingStreakWin,
    inboxZeroWin,
    categorySavings,
    categoryBelowAverageWin,
    groupStatuses,
    groupUnderWin,
    planConfirmedWin,
    boughtWithinPlan,
    wishBoughtInPlanWin,
    wishNowFitsWin,
    wishProgress,
    Win,
} from '../wins'

const days = (spent: Array<number | null>) =>
    spent.map((s, i) => ({ date: `2026-11-${String(8 + i).padStart(2, '0')}`, spent: s ?? 0, isFuture: s === null }))

describe('moneyWhole', () => {
    it('sem centavos e com espaço comum', () => {
        expect(moneyWhole(1234.56)).toBe('R$ 1.235')
        expect(moneyWhole(20)).toBe('R$ 20')
    })
})

describe('pickWins', () => {
    const w = (kind: Win['kind'], priority: number, value: number | null = null, id = kind): Win => ({ id, kind, title: kind, detail: null, value, priority })
    it('ordena por prioridade, um por tipo, no máximo 3; ignora nulos', () => {
        const picked = pickWins([w('INBOX_ZERO', 50), null, w('DAYS_UNDER', 20), w('GROUP_UNDER', 25, 10, 'a'), w('GROUP_UNDER', 25, 99, 'b'), w('PLAN_CONFIRMED', 60)])
        expect(picked.map((x) => x.id)).toEqual(['DAYS_UNDER', 'b', 'INBOX_ZERO'])
    })
})

describe('dias da semana', () => {
    it('status: futuro, sem gasto, dentro (≤ ideal) e acima', () => {
        expect(dayStatuses(days([0, 50, 100, 101, null]), 100).map((d) => d.status)).toEqual(['NO_SPEND', 'UNDER', 'UNDER', 'OVER', 'FUTURE'])
    })

    it('DAYS_UNDER conta só dias encerrados (antes de hoje); sem gasto conta como dentro', () => {
        const statuses = dayStatuses(days([0, 50, 300, 20, null, null, null]), 100)
        const win = daysUnderWin(statuses, '2026-11-11')
        expect(win?.title).toBe('2 de 3 dias dentro do ideal')
        expect(win?.value).toBe(2)
    })

    it('DAYS_UNDER exige ao menos 2 dias passados e ao menos 1 dentro', () => {
        const statuses = dayStatuses(days([10, 20, null, null, null, null, null]), 100)
        expect(daysUnderWin(statuses, '2026-11-09')).toBeNull() // só 1 dia passado
        const over = dayStatuses(days([300, 300, 5, null, null, null, null]), 100)
        expect(daysUnderWin(over, '2026-11-10')).toBeNull() // 0 de 2
    })
})

describe('recuperação e fechamento da semana', () => {
    const weekEnd = new Date(2026, 10, 14)
    it('acima do ritmo com saldo: disponível ÷ dias restantes (hoje incluído)', () => {
        expect(weekRecovery({ paceStatus: 'OVER', available: 300, reference: new Date(2026, 10, 12), weekEnd })).toEqual({ perDayToRecover: 100, untilDate: '2026-11-14' })
    })
    it('null no ritmo, sem saldo ou no último dia', () => {
        expect(weekRecovery({ paceStatus: 'ON_TRACK', available: 300, reference: new Date(2026, 10, 12), weekEnd })).toBeNull()
        expect(weekRecovery({ paceStatus: 'OVER', available: 0, reference: new Date(2026, 10, 12), weekEnd })).toBeNull()
        expect(weekRecovery({ paceStatus: 'OVER', available: 50, reference: weekEnd, weekEnd })).toBeNull()
    })
    it('weekClosed só no último dia; sobra quando fecha dentro', () => {
        expect(weekClosed({ reference: new Date(2026, 10, 13), weekEnd, limit: 700, spent: 500 })).toBeNull()
        expect(weekClosed({ reference: weekEnd, weekEnd, limit: 700, spent: 500 })).toEqual({ closedUnder: true, leftover: 200 })
        expect(weekClosed({ reference: weekEnd, weekEnd, limit: 700, spent: 800 })).toEqual({ closedUnder: false, leftover: 0 })
    })
})

describe('semanas passadas', () => {
    it('WEEK_UNDER: só com plano e sobra', () => {
        expect(weekUnderWin({ spent: 400, limit: 446.25, hasPlan: true, weekStart: '2026-11-22' })?.detail).toBe('Sobraram R$ 46 do limite')
        expect(weekUnderWin({ spent: 400, limit: 446.25, hasPlan: false, weekStart: 'x' })).toBeNull()
        expect(weekUnderWin({ spent: 500, limit: 446.25, hasPlan: true, weekStart: 'x' })).toBeNull()
        expect(weekUnderWin(null)).toBeNull()
    })
    it('WEEKS_STREAK a partir de 2', () => {
        expect(weeksStreakWin(1, 50, 'k')).toBeNull()
        expect(weeksStreakWin(3, 50, 'k')?.title).toBe('3 semanas seguidas no azul')
        expect(weeksStreakWin(3, 50, 'k')?.detail).toBe('Semana passada sobraram R$ 50')
    })
})

describe('registro e caixa de entrada', () => {
    it('sequência termina hoje ou ontem (hoje ainda pode ter registro)', () => {
        expect(loggingStreak(['2026-11-13', '2026-11-14', '2026-11-15'], '2026-11-15')).toBe(3)
        expect(loggingStreak(['2026-11-12', '2026-11-13', '2026-11-14'], '2026-11-15')).toBe(3)
        expect(loggingStreak(['2026-11-11', '2026-11-13', '2026-11-14'], '2026-11-15')).toBe(2)
        expect(loggingStreak(['2026-11-12'], '2026-11-15')).toBe(0)
    })
    it('LOGGING_STREAK a partir de 3 dias', () => {
        expect(loggingStreakWin(2, 'd')).toBeNull()
        expect(loggingStreakWin(5, 'd')?.title).toBe('Registrou gastos 5 dias seguidos')
    })
    it('INBOX_ZERO: zero sem categoria E categorização nos últimos 7 dias', () => {
        expect(inboxZeroWin({ uncategorized: 0, categorizedLast7Days: 1, todayISO: 'd' })?.title).toBe('Caixa de entrada zerada')
        expect(inboxZeroWin({ uncategorized: 0, categorizedLast7Days: 0, todayISO: 'd' })).toBeNull()
        expect(inboxZeroWin({ uncategorized: 2, categorizedLast7Days: 5, todayISO: 'd' })).toBeNull()
    })
})

describe('economia vs média', () => {
    const names = new Map([['c-del', 'Delivery'], ['c-merc', 'Mercado'], ['c-lazer', 'Lazer']])
    const averages = new Map([['c-del', 600], ['c-merc', 1500], ['c-lazer', 100], ['__none__', 999]])

    it('proporcional aos dias; só economia > 0; ignora categorias desconhecidas', () => {
        const savings = categorySavings({ averages, spentVariable: new Map([['c-del', 100], ['c-merc', 800], ['c-lazer', 40]]), names, elapsedDays: 10, totalDays: 30 })
        // Delivery: 200 esperado − 100 = 100; Mercado: 500 − 800 < 0; Lazer: 33,33 − 40 < 0.
        expect(savings).toEqual([{ categoryId: 'c-del', name: 'Delivery', saved: 100, expected: 200 }])
    })

    it('nada antes de 3 dias decorridos', () => {
        expect(categorySavings({ averages, spentVariable: new Map(), names, elapsedDays: 2, totalDays: 30 })).toEqual([])
    })

    it('CATEGORY_BELOW_AVG: ≥ R$ 20 e ≥ 15%', () => {
        expect(categoryBelowAverageWin([{ categoryId: 'c', name: 'Delivery', saved: 100, expected: 200 }])?.title).toBe('Delivery R$ 100 abaixo da sua média')
        expect(categoryBelowAverageWin([{ categoryId: 'c', name: 'Delivery', saved: 19, expected: 50 }])).toBeNull()
        expect(categoryBelowAverageWin([{ categoryId: 'c', name: 'Mercado', saved: 60, expected: 1000 }])).toBeNull() // 6%
    })

    it('wishProgress: só desejos em aberto que não cabem; origem só com uma categoria', () => {
        const wishes = [
            { id: 'w1', name: 'Tênis', status: 'OPEN', fits: false, priority: 1, estimatedAmount: 250 },
            { id: 'w2', name: 'Fone', status: 'OPEN', fits: true, priority: 0, estimatedAmount: 100 },
            { id: 'w3', name: 'Barato', status: 'OPEN', fits: false, priority: 2, estimatedAmount: 50 },
        ]
        expect(wishProgress([{ categoryId: 'c', name: 'Delivery', saved: 100, expected: 200 }], wishes)).toEqual([
            { wishId: 'w1', name: 'Tênis', pct: 40, sourceCategoryName: 'Delivery' },
            { wishId: 'w3', name: 'Barato', pct: 100, sourceCategoryName: 'Delivery' },
        ])
        const two = wishProgress(
            [
                { categoryId: 'a', name: 'A', saved: 50, expected: 100 },
                { categoryId: 'b', name: 'B', saved: 50, expected: 100 },
            ],
            wishes,
        )
        expect(two[0].sourceCategoryName).toBeNull()
        expect(wishProgress([], wishes)).toEqual([])
    })
})

describe('grupos', () => {
    const g = (id: string, plannedVariable: number, spentVariable: number, committed = 0, spentCommitted = 0, kind = 'LIFESTYLE') => ({
        id,
        kind,
        planned: plannedVariable + committed,
        plannedVariable,
        spent: spentVariable + spentCommitted,
        spentVariable,
    })

    it('status pelo variável proporcional; estourar o total é sempre OVER; Desejos fora', () => {
        const result = groupStatuses([g('a', 1000, 300), g('b', 1000, 500), g('c', 1000, 580), g('d', 100, 0, 500, 700), g('w', 0, 50, 0, 0, 'WISHES')], 0.5)
        expect(result).toEqual([
            { groupId: 'a', status: 'UNDER', remaining: 700 },
            { groupId: 'b', status: 'ON_TRACK', remaining: 500 },
            { groupId: 'c', status: 'OVER', remaining: 420 },
            { groupId: 'd', status: 'OVER', remaining: -100 },
        ])
    })

    it('GROUP_UNDER só com ≥ 30% do período', () => {
        const statuses = [{ groupId: 'a', status: 'UNDER' as const, remaining: 700 }]
        const names = new Map([['a', 'Estilo de vida']])
        expect(groupUnderWin(statuses, names, 0.2)).toBeNull()
        expect(groupUnderWin(statuses, names, 0.5)?.title).toBe('Estilo de vida abaixo do previsto')
    })
})

describe('plano e desejos', () => {
    it('PLAN_CONFIRMED com plano confirmado ou fechado', () => {
        expect(planConfirmedWin('CONFIRMED', 'k')?.title).toBe('Mês organizado')
        expect(planConfirmedWin('DRAFT', 'k')).toBeNull()
    })

    it('comprados dentro da margem livre, por prioridade', () => {
        const wishes = [
            { id: 'a', status: 'BOUGHT', priority: 0, estimatedAmount: 300, actualAmount: 280 },
            { id: 'b', status: 'BOUGHT', priority: 1, estimatedAmount: 500, actualAmount: null },
            { id: 'c', status: 'OPEN', priority: 2, estimatedAmount: 10, actualAmount: null },
        ]
        expect(boughtWithinPlan(wishes, 600)).toEqual(['a'])
        expect(boughtWithinPlan(wishes, 780)).toEqual(['a', 'b'])
        expect(wishBoughtInPlanWin(['a'], new Map([['a', 'Fone']]), 'k')?.title).toBe('Fone comprado sem sair do plano')
        expect(wishBoughtInPlanWin(['a', 'b'], new Map(), 'k')?.title).toBe('2 desejos comprados sem sair do plano')
        expect(wishBoughtInPlanWin([], new Map(), 'k')).toBeNull()
    })

    it('WISH_NOW_FITS: em aberto, cabe e foi anotado há ≥ 3 dias', () => {
        const today = new Date(2026, 10, 15)
        const base = { status: 'OPEN', fits: true, priority: 0 }
        expect(wishNowFitsWin([{ ...base, id: 'a', name: 'Fone', createdAt: new Date(2026, 10, 12, 20) }], today)?.title).toBe('Fone já cabe no seu mês')
        expect(wishNowFitsWin([{ ...base, id: 'a', name: 'Fone', createdAt: new Date(2026, 10, 13, 9) }], today)).toBeNull()
        expect(wishNowFitsWin([{ ...base, fits: false, id: 'a', name: 'Fone', createdAt: new Date(2026, 10, 1) }], today)).toBeNull()
    })
})
