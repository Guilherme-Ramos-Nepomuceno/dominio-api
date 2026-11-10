import { describe, it, expect } from 'vitest'
import { assignBillMonths, bankDateToLocal, billClosingDate, billInvoiceMonth, latestBillDays, paidBillIds, BankBill } from '../pluggy-bills'

const bill = (id: string, closing: string | null, due: string, total: number, payments: number[] = []): BankBill => ({
    id,
    billClosingDate: closing ? new Date(`${closing}T00:00:00.000Z`) : null,
    dueDate: new Date(`${due}T00:00:00.000Z`),
    totalAmount: total,
    payments: payments.map((amount) => ({ amount })),
})

describe('pluggy-bills', () => {
    it('lê a data pura do banco pelo dia em UTC (não vira o dia anterior no fuso do Brasil)', () => {
        const d = bankDateToLocal(new Date('2026-11-01T00:00:00.000Z'))
        expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 11, 1])
    })

    it('fatura do app é o mês em que a fatura do banco fecha', () => {
        // Nubank real: fecha dia 1, vence dia 9.
        expect(billInvoiceMonth(bill('a', '2026-11-01', '2026-11-09', 1473.34))).toEqual({ year: 2026, month: 11 })
    })

    it('sem data de fechamento, estima uma semana antes do vencimento', () => {
        const closing = billClosingDate(bill('a', null, '2026-11-12', 10))
        expect([closing.getMonth() + 1, closing.getDate()]).toEqual([11, 5])
    })

    it('duas faturas fechando no mesmo mês não se sobrescrevem — a mais nova vai pro mês seguinte', () => {
        const months = assignBillMonths([bill('jan31', '2026-01-31', '2026-02-07', 1), bill('jan01', '2026-01-01', '2026-01-08', 1)])
        expect(months.get('jan01')).toEqual({ year: 2026, month: 1 })
        expect(months.get('jan31')).toEqual({ year: 2026, month: 2 })
    })

    describe('quitação', () => {
        const now = new Date(2026, 10, 9) // 09/11/2026

        it('pagamentos cobrindo o total = paga', () => {
            expect(paidBillIds([bill('a', '2026-10-01', '2026-10-08', 830.36, [830.36])], now).has('a')).toBe(true)
        })

        it('pagamento parcial sem fatura posterior quitada = aberta', () => {
            expect(paidBillIds([bill('a', '2026-11-04', '2026-11-16', 2418.26, [100])], now).has('a')).toBe(false)
        })

        it('fatura posterior quitada quita as anteriores (pagamento registrado na fatura vizinha)', () => {
            // Inter real: agosto aparece com 232,81 pagos de 622,39; setembro quitado.
            const paid = paidBillIds([bill('ago', '2026-08-04', '2026-08-12', 622.39, [232.81]), bill('set', '2026-09-04', '2026-09-12', 18.96, [18.96])], now)
            expect(paid.has('ago')).toBe(true)
            expect(paid.has('set')).toBe(true)
        })

        it('não propaga pra frente: fatura nova sem pagamento continua aberta', () => {
            const paid = paidBillIds([bill('out', '2026-10-05', '2026-10-16', 2446.71, [4728.19]), bill('nov', '2026-11-04', '2026-11-16', 2418.26)], now)
            expect(paid.has('out')).toBe(true)
            expect(paid.has('nov')).toBe(false)
        })

        it('total zero antes do vencimento NÃO é paga (fatura ainda não consolidada)', () => {
            // Inter real: fechou 05/11 com total 0 e compras dentro, vence 12/11.
            expect(paidBillIds([bill('nov', '2026-11-05', '2026-11-12', 0)], now).has('nov')).toBe(false)
        })

        it('total zero depois do vencimento = paga', () => {
            expect(paidBillIds([bill('jun', '2026-06-05', '2026-06-12', 0)], now).has('jun')).toBe(true)
        })
    })

    it('dias padrão do cartão vêm da fatura mais recente', () => {
        expect(latestBillDays([bill('a', '2026-10-05', '2026-10-16', 1), bill('b', '2026-11-04', '2026-11-16', 1)])).toEqual({ closingDay: 4, dueDay: 16 })
        expect(latestBillDays([])).toBeNull()
    })
})
