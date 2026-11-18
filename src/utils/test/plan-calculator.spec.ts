import { describe, it, expect } from 'vitest'
import {
    summarizeExpensesByCategory,
    sumIncome,
    incomeProgress,
    averageVariableSpend,
    computeWishFits,
    UNCATEGORIZED_KEY,
} from '../plan-calculator'
import { commitmentKind, hasInstallmentMark } from '../expense-classification'
import { defaultKindForCategoryName, normalizeName } from '../category-groups'

const expense = (overrides: any = {}) => ({
    id: overrides.id ?? 'tx',
    description: 'Compra',
    amount: 100,
    type: 'EXPENSE',
    status: 'PAID',
    date: new Date(2026, 10, 10, 12),
    recurrence: 'NONE',
    parentId: null,
    installments: null,
    categoryId: 'cat-1',
    category: { type: 'EXPENSE', excludedFromTotals: false },
    ...overrides,
})

describe('commitmentKind', () => {
    it('parcela tem precedência sobre recorrência (as duas usam parentId)', () => {
        expect(commitmentKind({ installments: 3, parentId: 'p' })).toBe('INSTALLMENT')
        expect(commitmentKind({ recurrence: 'MONTHLY' })).toBe('RECURRING')
        expect(commitmentKind({ parentId: 'p', recurrence: 'NONE' })).toBe('RECURRING')
        expect(commitmentKind({ status: 'PENDING' })).toBe('PENDING')
        expect(commitmentKind({ status: 'PAID', installments: 1 })).toBeNull()
    })

    const creditOnly = { hasCredit: true, hasDebit: false }
    const combined = { hasCredit: true, hasDebit: true }

    it('compra no crédito pendente (fatura aberta) não é comprometida: é gasto variável', () => {
        expect(commitmentKind({ status: 'PENDING', card: creditOnly })).toBeNull()
        expect(commitmentKind({ status: 'PENDING', card: combined, paymentMethod: 'CREDIT' })).toBeNull()
    })

    it('conta pendente fora do crédito continua comprometida', () => {
        expect(commitmentKind({ status: 'PENDING' })).toBe('PENDING')
        expect(commitmentKind({ status: 'PENDING', card: combined, paymentMethod: 'DEBIT' })).toBe('PENDING')
        expect(commitmentKind({ status: 'PENDING', card: { hasCredit: false, hasDebit: true } })).toBe('PENDING')
    })

    it('parcela no crédito segue comprometida pela marca na descrição, paga ou não', () => {
        const credit = { card: creditOnly }
        expect(commitmentKind({ ...credit, status: 'PENDING', description: 'RenatoApareci PARC 01/03 VARZEA GRANDBR' })).toBe('INSTALLMENT')
        expect(commitmentKind({ ...credit, status: 'PENDING', description: 'Edsondias 1/2' })).toBe('INSTALLMENT')
        expect(commitmentKind({ ...credit, status: 'PAID', description: 'Edsondias 2/2' })).toBe('INSTALLMENT')
        expect(commitmentKind({ ...credit, status: 'PENDING', description: 'Supermercado' })).toBeNull()
    })
})

describe('hasInstallmentMark', () => {
    it('reconhece PARC n/m e n/m no fim; ignora o que não parece parcela', () => {
        expect(hasInstallmentMark('AMAZONMKTPLC* PARC 05/09 SANTO ANDRE BR')).toBe(true)
        expect(hasInstallmentMark('Edsondias 1/2')).toBe(true)
        expect(hasInstallmentMark('Edsondias 3/2')).toBe(false)
        expect(hasInstallmentMark('PIX 04/11 11:06 FULANO')).toBe(false)
        expect(hasInstallmentMark('Mercado')).toBe(false)
        expect(hasInstallmentMark(null)).toBe(false)
    })
})

describe('summarizeExpensesByCategory', () => {
    const until = new Date(2026, 10, 15, 23, 59, 59, 999)

    it('separa comprometido (período inteiro) de gasto (até hoje) e gasto variável', () => {
        const result = summarizeExpensesByCategory(
            [
                expense({ id: 'a', amount: 50 }),
                expense({ id: 'b', amount: 200, recurrence: 'MONTHLY', date: new Date(2026, 10, 5, 12) }),
                // Parcela futura: comprometida, mas ainda não gasta.
                expense({ id: 'c', amount: 30, installments: 10, parentId: 'p', date: new Date(2026, 10, 20, 12) }),
                // Conta a pagar já vencida (pendente): comprometida e gasta.
                expense({ id: 'd', amount: 70, status: 'PENDING', date: new Date(2026, 10, 12, 12) }),
                // Variável no futuro (agendada): não entra em nada ainda.
                expense({ id: 'e', amount: 999, date: new Date(2026, 10, 25, 12) }),
            ],
            until,
        )

        const cat = result.get('cat-1')!
        expect(cat.committed).toBe(300)
        expect(cat.spent).toBe(320)
        expect(cat.spentVariable).toBe(50)
        expect(cat.committedItems.map((i) => [i.transactionId, i.kind])).toEqual([
            ['b', 'RECURRING'],
            ['d', 'PENDING'],
            ['c', 'INSTALLMENT'],
        ])
    })

    it('ignora cancelada, receita e transferência; sem categoria vai pro bucket próprio', () => {
        const result = summarizeExpensesByCategory(
            [
                expense({ status: 'CANCELLED' }),
                expense({ type: 'INCOME', category: { type: 'INCOME' } }),
                expense({ category: { type: 'EXPENSE', excludedFromTotals: true } }),
                expense({ description: 'Transferência entre contas' }),
                expense({ categoryId: null, category: null, amount: 40 }),
            ],
            until,
        )
        expect(result.get('cat-1')).toBeUndefined()
        expect(result.get(UNCATEGORIZED_KEY)!.spent).toBe(40)
    })
})

describe('summarizeExpensesByCategory com cartão', () => {
    it('compra no crédito pendente conta como gasto variável, não como comprometido', () => {
        const until = new Date(2026, 10, 15, 23, 59, 59, 999)
        const credit = { hasCredit: true, hasDebit: false }
        const result = summarizeExpensesByCategory(
            [
                expense({ id: 'mercado', amount: 80, status: 'PENDING', card: credit, date: new Date(2026, 10, 5, 12) }),
                expense({ id: 'parcela', amount: 500, status: 'PENDING', card: credit, description: 'Edsondias 1/2', date: new Date(2026, 10, 13, 12) }),
                expense({ id: 'boleto', amount: 150, status: 'PENDING', date: new Date(2026, 10, 7, 12) }),
            ],
            until,
        )
        const cat = result.get('cat-1')!
        expect(cat.committedItems.map((i) => [i.transactionId, i.kind])).toEqual([
            ['boleto', 'PENDING'],
            ['parcela', 'INSTALLMENT'],
        ])
        expect(cat.committed).toBe(650)
        expect(cat.spent).toBe(730)
        expect(cat.spentVariable).toBe(80)
    })
})

describe('sumIncome / averageVariableSpend', () => {
    it('receita prevista soma pendentes e recebidas, ignora cancelada e transferência', () => {
        const income = (o: any) => ({ ...expense(o), type: 'INCOME', category: { type: 'INCOME' } })
        expect(
            sumIncome([
                income({ amount: 3000 }),
                income({ amount: 500, status: 'PENDING', recurrence: 'MONTHLY' }),
                income({ amount: 999, status: 'CANCELLED' }),
                income({ amount: 50, description: 'Transferência entre contas' }),
                expense({ amount: 10 }),
            ]),
        ).toBe(3500)
    })

    it('andamento da renda separa recebida, a receber e atrasada', () => {
        const income = (o: any) => ({ ...expense(o), type: 'INCOME', category: { type: 'INCOME' } })
        const today = new Date(2026, 10, 15, 9)
        expect(
            incomeProgress(
                [
                    income({ amount: 3000, date: new Date(2026, 10, 5, 12) }),
                    income({ amount: 800, status: 'PENDING', date: new Date(2026, 10, 10, 12) }),
                    income({ amount: 200, status: 'PENDING', date: new Date(2026, 10, 15, 0) }),
                    income({ amount: 500, status: 'PENDING', date: new Date(2026, 10, 25, 12) }),
                    income({ amount: 999, status: 'CANCELLED' }),
                    expense({ amount: 10 }),
                ],
                today,
            ),
        ).toEqual({ received: 3000, pendingAhead: 700, pendingLate: 800 })
    })

    it('média do variável divide pelos períodos com movimento e ignora o comprometido', () => {
        const avg = averageVariableSpend([
            [expense({ amount: 300 }), expense({ amount: 1000, recurrence: 'MONTHLY' })],
            [expense({ amount: 100 })],
            [], // conta ainda não existia
        ])
        expect(avg.get('cat-1')).toBe(200)
    })

    it('sem histórico nenhum, média vazia', () => {
        expect(averageVariableSpend([[], [], []]).size).toBe(0)
    })
})

describe('computeWishFits', () => {
    const wish = (id: string, priority: number, estimatedAmount: number, status = 'OPEN', actualAmount: number | null = null) => ({
        id,
        priority,
        estimatedAmount,
        status,
        actualAmount,
    })

    it('consome a margem por prioridade; o primeiro que não cabe mostra quanto falta, os seguintes o próprio valor', () => {
        const { fits, wishesPlanned } = computeWishFits(
            [wish('c', 2, 300), wish('a', 0, 200), wish('b', 1, 250), wish('d', 3, 50)],
            500,
        )
        expect(fits.get('a')).toEqual({ fits: true, missing: 0 })
        expect(fits.get('b')).toEqual({ fits: true, missing: 0 })
        expect(fits.get('c')).toEqual({ fits: false, missing: 250 })
        expect(fits.get('d')).toEqual({ fits: false, missing: 50 })
        expect(wishesPlanned).toBe(450)
    })

    it('comprado desconta da margem antes (valor real, ou estimado sem real)', () => {
        const { fits, wishesPlanned } = computeWishFits(
            [wish('x', 0, 100, 'BOUGHT', 120), wish('y', 1, 80, 'BOUGHT'), wish('z', 2, 150)],
            300,
        )
        expect(fits.get('x')).toEqual({ fits: true, missing: 0 })
        expect(fits.get('z')).toEqual({ fits: false, missing: 50 })
        expect(wishesPlanned).toBe(200)
    })

    it('margem negativa: nenhum desejo cabe', () => {
        const { fits } = computeWishFits([wish('a', 0, 10)], -50)
        expect(fits.get('a')).toEqual({ fits: false, missing: 60 })
    })
})

describe('grupos padrão por nome de categoria', () => {
    it('normaliza acento e caixa', () => {
        expect(normalizeName('  Alimentação  ')).toBe('alimentacao')
    })

    it('distribui em Essenciais / Futuro / Estilo de vida', () => {
        expect(defaultKindForCategoryName('Alimentação')).toBe('ESSENTIALS')
        expect(defaultKindForCategoryName('SUPERMERCADO')).toBe('ESSENTIALS')
        expect(defaultKindForCategoryName('Saúde e bem-estar')).toBe('ESSENTIALS')
        expect(defaultKindForCategoryName('Conta de Luz')).toBe('ESSENTIALS')
        expect(defaultKindForCategoryName('Investimentos')).toBe('FUTURE')
        expect(defaultKindForCategoryName('Reserva de emergência')).toBe('FUTURE')
        expect(defaultKindForCategoryName('Lazer')).toBe('LIFESTYLE')
        expect(defaultKindForCategoryName('Restaurantes')).toBe('LIFESTYLE')
    })
})
