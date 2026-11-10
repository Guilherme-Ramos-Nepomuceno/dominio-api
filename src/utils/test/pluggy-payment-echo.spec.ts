import { describe, it, expect } from 'vitest'
import { looksLikeCreditCardPaymentEcho } from '../pluggy-payment-echo'

describe('looksLikeCreditCardPaymentEcho', () => {
    it.each([
        ['Nubank', { description: 'Pagamento recebido', category: 'Credit card payment' }],
        ['BB (categoria "Transfer - Cash")', { description: 'PGTO. CASH AG.     1234 000123400 200100', category: 'Transfer - Cash' }],
        ['Inter (sem categoria de pagamento)', { description: 'pagamento on line', category: null }],
        ['Pagto abreviado', { description: 'PAGTO FATURA', category: null }],
    ])('reconhece o pagamento da fatura visto de dentro do cartão: %s', (_bank, t) => {
        expect(looksLikeCreditCardPaymentEcho(t)).toBe(true)
    })

    it.each([
        ['estorno', { description: 'Estorno de compra - pagamento duplicado', category: null }],
        ['compra com "pag" no nome', { description: 'Pag*Steam 2/2', category: 'Games' }],
        ['cashback/crédito qualquer', { description: 'Crédito de cashback', category: 'Other' }],
    ])('não confunde com entrada de verdade: %s', (_label, t) => {
        expect(looksLikeCreditCardPaymentEcho(t)).toBe(false)
    })
})
