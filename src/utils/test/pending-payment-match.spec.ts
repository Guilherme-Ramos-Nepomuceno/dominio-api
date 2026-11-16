import { describe, it, expect } from 'vitest'
import { pairPendingPayments, scorePaymentMatch, findBestPendingForPayment, type PendingBill, type BankPayment } from '../pending-payment-match'

const d = (iso: string) => new Date(`${iso}T12:00:00`)
const HAB = 'card-habitacao'
const MAIN = 'card-principal'

const pending = (over: Partial<PendingBill>): PendingBill => ({ id: 'p', description: 'Conta', amount: 100, date: d('2026-11-09'), type: 'EXPENSE', cardId: HAB, ...over })
const payment = (over: Partial<BankPayment>): BankPayment => ({ id: 't', description: 'X', amount: 100, date: d('2026-11-09'), type: 'EXPENSE', cardId: HAB, ...over })

describe('scorePaymentMatch', () => {
    it('mesma conta + valor exato + mesma data casa mesmo com nome diferente ("Produto caixa" × "PREV CAIXA")', () => {
        expect(scorePaymentMatch(pending({ description: 'Produto caixa', amount: 150 }), payment({ description: 'PREV CAIXA', amount: 150 }))).not.toBeNull()
    })

    it('aceita alguns dias de diferença ("Itbi" 07/11 × boleto pago 05/11)', () => {
        const p = pending({ description: 'Itbi', amount: 225.13, date: d('2026-11-07'), cardId: MAIN })
        const t = payment({ description: 'PAG BOLETO CONSTRUTORA MODELO LTDA', amount: 225.13, date: d('2026-11-05'), cardId: MAIN })
        expect(scorePaymentMatch(p, t)).not.toBeNull()
    })

    it('conta diferente não casa', () => {
        expect(scorePaymentMatch(pending({ amount: 150 }), payment({ amount: 150, cardId: MAIN }))).toBeNull()
    })

    it('fora da janela de 5 dias não casa', () => {
        expect(scorePaymentMatch(pending({ date: d('2026-11-09') }), payment({ date: d('2026-11-15') }))).toBeNull()
    })

    it('valor diferente sem nome parecido não casa ("Ipva" 134,94 × "SEFAZ ICMS" 136,49)', () => {
        const p = pending({ description: 'Ipva', amount: 134.94, date: d('2026-09-30'), cardId: MAIN })
        const t = payment({ description: 'IMPOSTOS SEFAZ - MT - ICMS', amount: 136.49, date: d('2026-10-01'), cardId: MAIN })
        expect(scorePaymentMatch(p, t)).toBeNull()
    })

    it('valor diferente casa quando o nome bate e a diferença é até 15% (conta de luz)', () => {
        expect(scorePaymentMatch(pending({ description: 'Energisa', amount: 200 }), payment({ description: 'ENERGISA MT', amount: 221 }))).not.toBeNull()
        expect(scorePaymentMatch(pending({ description: 'Energisa', amount: 200 }), payment({ description: 'ENERGISA MT', amount: 240 }))).toBeNull()
    })

    it('usa a descrição original do banco quando a pessoa renomeou o lançamento', () => {
        expect(scorePaymentMatch(pending({ description: 'Wellhub', amount: 90 }), payment({ description: 'Academia', originalDescription: 'WELLHUB FULANO', amount: 99 }))).not.toBeNull()
    })

    it('tipo diferente (receita × despesa) não casa', () => {
        expect(scorePaymentMatch(pending({ type: 'INCOME' }), payment({ type: 'EXPENSE' }))).toBeNull()
    })

    it('pendência sem conta: valor exato só vale bem perto do vencimento, ou com nome parecido', () => {
        expect(scorePaymentMatch(pending({ cardId: null }), payment({ date: d('2026-11-10') }))).not.toBeNull()
        expect(scorePaymentMatch(pending({ cardId: null }), payment({ date: d('2026-11-13') }))).toBeNull()
        expect(scorePaymentMatch(pending({ cardId: null, description: 'Aluguel' }), payment({ description: 'PIX ALUGUEL', date: d('2026-11-13') }))).not.toBeNull()
    })
})

describe('pairPendingPayments', () => {
    it('cada mês fica com o próprio pagamento (duas "Produto caixa" de R$ 150)', () => {
        const pendings = [
            pending({ id: 'out', description: 'Produto caixa', amount: 150, date: d('2026-10-09') }),
            pending({ id: 'nov', description: 'Produto caixa', amount: 150, date: d('2026-11-09') }),
        ]
        const payments = [
            payment({ id: 'prev-out', description: 'PREV CAIXA', amount: 150, date: d('2026-10-09') }),
            payment({ id: 'prev-nov', description: 'PREV CAIXA', amount: 150, date: d('2026-11-09') }),
            payment({ id: 'condominio', description: 'PAG BOLETO CONDOMINIO VOX', amount: 150, date: d('2026-11-07'), cardId: MAIN }),
        ]
        expect(pairPendingPayments(pendings, payments)).toEqual(
            expect.arrayContaining([
                { pendingId: 'out', paymentId: 'prev-out' },
                { pendingId: 'nov', paymentId: 'prev-nov' },
            ]),
        )
        expect(pairPendingPayments(pendings, payments)).toHaveLength(2)
    })

    it('um pagamento não é usado por duas pendências', () => {
        const pendings = [pending({ id: 'a', date: d('2026-11-08') }), pending({ id: 'b', date: d('2026-11-10') })]
        const result = pairPendingPayments(pendings, [payment({ id: 'x', date: d('2026-11-09') })])
        expect(result).toHaveLength(1)
    })

    it('respeita o par que a pessoa disse que não é', () => {
        const result = pairPendingPayments([pending({ id: 'a' })], [payment({ id: 'x' })], new Set(['a:x']))
        expect(result).toEqual([])
    })
})

describe('findBestPendingForPayment', () => {
    it('prefere a pendência com valor exato e data mais perto', () => {
        const pendings = [pending({ id: 'longe', date: d('2026-11-13') }), pending({ id: 'perto', date: d('2026-11-09') })]
        expect(findBestPendingForPayment(payment({ date: d('2026-11-09') }), pendings)?.id).toBe('perto')
    })
})
