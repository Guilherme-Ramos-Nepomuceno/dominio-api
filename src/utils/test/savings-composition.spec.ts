import { describe, it, expect } from 'vitest'
import { distributeDelta, isLikelyWithdrawal, shrinkObjectiveAllocations, composeManualPart, sumRows } from '../savings-composition'

const G = 'guardado'

describe('distributeDelta', () => {
    it('sem nenhuma reserva ainda, o que entra vai para Guardado', () => {
        expect(distributeDelta([], 100, G)).toEqual([{ goalId: G, amount: 100 }])
    })

    it('rendimento sobe na proporção do que cada reserva tem', () => {
        const out = distributeDelta([{ goalId: 'emerg', amount: 800 }, { goalId: 'viagem', amount: 200 }], 100, G)
        expect(out).toEqual([{ goalId: 'emerg', amount: 880 }, { goalId: 'viagem', amount: 220 }])
    })

    it('a divisão de centavos nunca perde nem cria dinheiro', () => {
        const rows = [{ goalId: 'a', amount: 1 }, { goalId: 'b', amount: 1 }, { goalId: 'c', amount: 1 }]
        const out = distributeDelta(rows, 0.1, G)
        expect(sumRows(out)).toBeCloseTo(3.1, 10)
    })

    it('resgate sai primeiro de Guardado', () => {
        const out = distributeDelta([{ goalId: G, amount: 500 }, { goalId: 'emerg', amount: 1000 }], -300, G)
        expect(out).toEqual([{ goalId: G, amount: 200 }, { goalId: 'emerg', amount: 1000 }])
    })

    it('se Guardado não basta, o resto sai das outras na proporção', () => {
        const out = distributeDelta(
            [{ goalId: G, amount: 100 }, { goalId: 'a', amount: 600 }, { goalId: 'b', amount: 300 }],
            -400,
            G,
        )
        // 100 de Guardado, 300 divididos 2/3 e 1/3
        expect(out).toEqual([{ goalId: G, amount: 0 }, { goalId: 'a', amount: 400 }, { goalId: 'b', amount: 200 }])
    })

    it('resgate total zera tudo', () => {
        const out = distributeDelta([{ goalId: G, amount: 100 }, { goalId: 'a', amount: 900 }], -1000, G)
        expect(out.every((r) => r.amount === 0)).toBe(true)
    })

    it('nunca deixa uma reserva negativa, mesmo pedindo mais do que existe', () => {
        const out = distributeDelta([{ goalId: 'a', amount: 50 }], -80, G)
        expect(out).toEqual([{ goalId: 'a', amount: 0 }])
    })

    it('mudança zero não altera nada', () => {
        const rows = [{ goalId: 'a', amount: 10 }]
        expect(distributeDelta(rows, 0, G)).toEqual(rows)
    })
})

describe('shrinkObjectiveAllocations', () => {
    it('não mexe quando o saldo cobre o separado', () => {
        expect(shrinkObjectiveAllocations(1000, [{ goalId: 'o1', amount: 600 }, { goalId: 'o2', amount: 400 }])).toEqual([])
    })

    it('corta dos objetivos na proporção quando o saldo cai', () => {
        const out = shrinkObjectiveAllocations(500, [{ goalId: 'o1', amount: 600 }, { goalId: 'o2', amount: 400 }])
        expect(out).toEqual([
            { goalId: 'o1', from: 600, to: 300 },
            { goalId: 'o2', from: 400, to: 200 },
        ])
    })

    it('saldo zero tira todas as separações', () => {
        const out = shrinkObjectiveAllocations(0, [{ goalId: 'o1', amount: 100 }])
        expect(out).toEqual([{ goalId: 'o1', from: 100, to: 0 }])
    })
})

describe('composeManualPart', () => {
    it('mostra as fontes e o que sobra sem detalhar', () => {
        const out = composeManualPart(1000, 400, [{ id: 's1', amount: 200 }])
        expect(out).toEqual({ sources: [{ id: 's1', amount: 200 }], rest: 400 })
    })

    it('corta as fontes mais novas quando o saldo caiu abaixo delas', () => {
        const out = composeManualPart(500, 0, [{ id: 's1', amount: 400 }, { id: 's2', amount: 300 }])
        expect(out).toEqual({ sources: [{ id: 's1', amount: 400 }, { id: 's2', amount: 100 }], rest: 0 })
    })

    it('parte do banco maior que o saldo não deixa nada manual', () => {
        expect(composeManualPart(100, 300, [{ id: 's1', amount: 50 }])).toEqual({ sources: [{ id: 's1', amount: 0 }], rest: 0 })
    })
})

describe('queda que não é resgate', () => {
    it('divide a queda entre todas as reservas, inclusive Guardado', () => {
        const out = distributeDelta([{ goalId: G, amount: 500 }, { goalId: 'a', amount: 500 }], -100, G, false)
        expect(out).toEqual([{ goalId: G, amount: 450 }, { goalId: 'a', amount: 450 }])
    })
})

describe('isLikelyWithdrawal', () => {
    it('saldo que zera é resgate', () => {
        expect(isLikelyWithdrawal(10, 0)).toBe(true)
    })
    it('queda grande é resgate', () => {
        expect(isLikelyWithdrawal(10000, 7000)).toBe(true)
    })
    it('oscilação pequena não é', () => {
        expect(isLikelyWithdrawal(10000, 9900)).toBe(false)
        expect(isLikelyWithdrawal(100, 90)).toBe(false)
    })
    it('alta não é resgate', () => {
        expect(isLikelyWithdrawal(100, 200)).toBe(false)
    })
})
