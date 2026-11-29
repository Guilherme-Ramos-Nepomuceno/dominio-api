import { describe, expect, it } from 'vitest'
import { buildDemoData, invoiceFor } from '../demo-data'
import { DEFAULT_CATEGORIES } from '../default-categories'

// Datas que costumam quebrar cálculo de mês: virada de ano, fevereiro, dia 31,
// começo de mês (pouco histórico no mês atual) e o dia do fechamento.
const DAYS = ['2027-01-01T15:00:00Z', '2026-02-28T15:00:00Z', '2026-03-31T15:00:00Z', '2026-11-02T15:00:00Z', '2026-11-29T15:00:00Z', '2026-07-25T15:00:00Z']
const CATEGORY_NAMES = new Set(DEFAULT_CATEGORIES.map((c) => c.name))

describe('buildDemoData', () => {
    for (const iso of DAYS) {
        describe(`hoje = ${iso.slice(0, 10)}`, () => {
            const data = buildDemoData(new Date(iso))
            const endOfToday = new Date(data.today.getFullYear(), data.today.getMonth(), data.today.getDate(), 23, 59, 59)

            it('só usa categorias que toda conta nova tem', () => {
                for (const t of data.transactions) if (t.category) expect(CATEGORY_NAMES.has(t.category)).toBe(true)
                for (const p of data.plans) for (const name of Object.keys(p.planned)) expect(CATEGORY_NAMES.has(name)).toBe(true)
                for (const w of data.wishes) expect(CATEGORY_NAMES.has(w.category)).toBe(true)
            })

            it('o que está no futuro é só recorrência ou parcela, e fica pendente', () => {
                const future = data.transactions.filter((t) => t.date > endOfToday)
                expect(future.length).toBeGreaterThan(0)
                for (const t of future) {
                    expect(t.recurrence === 'MONTHLY' || (t.installments ?? 0) > 1).toBe(true)
                    expect(t.status).toBe('PENDING')
                }
            })

            it('toda compra no crédito tem a fatura certa, e a fatura existe', () => {
                const cards = new Map(data.cards.map((c) => [c.key, c]))
                const invoices = new Set(data.invoices.map((i) => `${i.card}:${i.year}-${i.month}`))
                for (const t of data.transactions.filter((x) => x.paymentMethod === 'CREDIT')) {
                    const card = cards.get(t.card)!
                    const expected = invoiceFor(t.date, card.closingDate!, card.dueDate!)
                    expect(t.invoice).toEqual({ year: expected.year, month: expected.month })
                    expect(invoices.has(`${t.card}:${t.invoice!.year}-${t.invoice!.month}`)).toBe(true)
                }
            })

            it('tem o que classificar, um mês fechado, plano do mês e parcelas ligadas à primeira', () => {
                expect(data.transactions.some((t) => t.account === 'ana' && t.category === null)).toBe(true)
                expect(data.plans.filter((p) => p.close)).toHaveLength(1)
                expect(data.plans.some((p) => !p.close && p.year === data.today.getFullYear() && p.month === data.today.getMonth() + 1)).toBe(true)
                const keys = new Set(data.transactions.map((t) => t.key))
                for (const t of data.transactions) if (t.parentKey) expect(keys.has(t.parentKey)).toBe(true)
                expect(data.transactions.filter((t) => t.description === 'Notebook')).toHaveLength(10)
            })
        })
    }

    it('é determinístico: o mesmo dia gera os mesmos dados', () => {
        const a = buildDemoData(new Date('2026-11-29T15:00:00Z'))
        const b = buildDemoData(new Date('2026-11-29T15:00:00Z'))
        expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    })
})

describe('invoiceFor', () => {
    it('compra antes do fechamento cai na fatura do mês; no dia do fechamento, na seguinte', () => {
        expect(invoiceFor(new Date(2026, 10, 24, 12), 25, 5)).toMatchObject({ year: 2026, month: 11 })
        expect(invoiceFor(new Date(2026, 10, 25, 12), 25, 5)).toMatchObject({ year: 2026, month: 12 })
        expect(invoiceFor(new Date(2026, 11, 26, 12), 25, 5)).toMatchObject({ year: 2027, month: 1 })
    })

    it('vencimento menor que o fechamento cai no mês seguinte ao fechamento', () => {
        const inv = invoiceFor(new Date(2026, 10, 10, 12), 25, 5)
        expect(inv.closingDate).toEqual(new Date(2026, 10, 25))
        expect(inv.dueDate).toEqual(new Date(2026, 11, 5))
    })
})
