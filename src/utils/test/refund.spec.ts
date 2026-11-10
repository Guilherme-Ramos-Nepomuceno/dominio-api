import { describe, it, expect } from 'vitest'
import { isRefundCategoryName, looksLikeRefundDescription, pickRefundedPurchase, refundMerchantKey, RefundCandidate } from '../refund'
import { asSpending } from '../expense-classification'
import { summarizeExpensesByCategory, sumIncome } from '../plan-calculator'

const d = (s: string) => new Date(`${s}T12:00:00`)
const cand = (id: string, date: string, amount: number, merchantKey: string | null, categoryId = 'lazer'): RefundCandidate => ({ id, date: d(date), amount, merchantKey, categoryId })

describe('estorno — regras', () => {
    it('reconhece a categoria que a pessoa já tinha criado com esse sentido', () => {
        expect(isRefundCategoryName('estorno')).toBe(true)
        expect(isRefundCategoryName(' Estornos ')).toBe(true)
        expect(isRefundCategoryName('Devolução')).toBe(true)
        expect(isRefundCategoryName('Estorno de juros')).toBe(false)
    })

    it('reconhece estorno pelo texto do banco na conta', () => {
        expect(looksLikeRefundDescription('ESTORNO DEBITO')).toBe(true)
        expect(looksLikeRefundDescription('Devolução de compra')).toBe(true)
        expect(looksLikeRefundDescription('PIX RECEBIDO MARIANA')).toBe(false)
    })

    it('chave do comerciante sem as palavras de estorno', () => {
        expect(refundMerchantKey('estorno amazon')).toBe('amazon')
        expect(refundMerchantKey('estorno debito')).toBeNull()
    })

    it('mesmo comerciante e mesmo valor ganha (caso real Shein)', () => {
        const picked = pickRefundedPurchase({ amount: 167.28, merchantKey: 'shein' }, [cand('a', '2026-03-05', 167.28, 'shein'), cand('b', '2026-04-10', 196.58, 'shein')], new Set())
        expect(picked?.id).toBe('a')
    })

    it('estorno parcial: compra mais recente do comerciante com valor maior', () => {
        const picked = pickRefundedPurchase({ amount: 26.91, merchantKey: 'shein' }, [cand('a', '2026-03-05', 167.28, 'shein'), cand('b', '2026-04-10', 196.58, 'shein')], new Set())
        expect(picked?.id).toBe('b')
    })

    it('sem comerciante, valor exato — cada compra serve a um estorno só (2x ESTORNO DEBITO de R$ 56)', () => {
        const pool = [cand('c1', '2026-10-18', 56, 'compra c cartao 23 43 central', 'alim'), cand('c2', '2026-10-18', 56, 'compra c cartao 23 42 central', 'alim')]
        const used = new Set<string>()
        const first = pickRefundedPurchase({ amount: 56, merchantKey: 'estorno debito' }, pool, used)
        const second = pickRefundedPurchase({ amount: 56, merchantKey: 'estorno debito' }, pool, used)
        expect(new Set([first?.id, second?.id])).toEqual(new Set(['c1', 'c2']))
        expect(pickRefundedPurchase({ amount: 56, merchantKey: 'estorno debito' }, pool, used)).toBeNull()
    })

    it('nada parecido = sem destino (fica no balde Estorno)', () => {
        expect(pickRefundedPurchase({ amount: 40.15, merchantKey: 'amazon marketplace' }, [cand('a', '2026-03-01', 10, 'ifood')], new Set())).toBeNull()
    })
})

describe('estorno — nos totais', () => {
    const lazer = { id: 'lazer', name: 'Lazer', type: 'EXPENSE', excludedFromTotals: false, isRefund: false }
    const estorno = { id: 'est', name: 'Estorno', type: 'INCOME', excludedFromTotals: false, isRefund: true }
    const salario = { id: 'sal', name: 'Salário', type: 'INCOME', excludedFromTotals: false, isRefund: false }
    const until = d('2026-03-31')
    const purchase = { id: 'p', type: 'EXPENSE', amount: 167.28, date: d('2026-03-05'), status: 'PAID', categoryId: 'lazer', category: lazer }
    const refund = { id: 'r', type: 'INCOME', amount: 100, date: d('2026-03-06'), status: 'PAID', categoryId: 'est', category: estorno, refundCategoryId: 'lazer', refundCategory: lazer }
    const income = { id: 's', type: 'INCOME', amount: 5000, date: d('2026-03-01'), status: 'PAID', categoryId: 'sal', category: salario }

    it('estorno desconta do gasto da categoria da compra, não vira receita', () => {
        const txs = [purchase, refund, income].map(asSpending)
        expect(summarizeExpensesByCategory(txs, until).get('lazer')!.spent).toBe(67.28)
        expect(sumIncome(txs)).toBe(5000)
    })

    it('estorno sem compra encontrada desconta no próprio balde Estorno (negativo)', () => {
        const orphan = { ...refund, refundCategoryId: null, refundCategory: null }
        const byCategory = summarizeExpensesByCategory([purchase, orphan].map(asSpending), until)
        expect(byCategory.get('lazer')!.spent).toBe(167.28)
        expect(byCategory.get('est')!.spent).toBe(-100)
    })

    it('lançamento comum passa igual', () => {
        expect(asSpending(purchase)).toBe(purchase)
        expect(asSpending(income)).toBe(income)
    })
})
