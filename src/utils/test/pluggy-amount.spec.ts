import { describe, expect, it } from 'vitest'
import { pluggyAmountInAccountCurrency } from '../pluggy-amount'

describe('pluggyAmountInAccountCurrency', () => {
    it('compra em moeda estrangeira usa o valor cobrado em reais', () => {
        // Caso real: Latam no Chile — CLP 52.470 cobrado como R$ 282,78.
        expect(pluggyAmountInAccountCurrency({ amount: 52470, currencyCode: 'CLP', amountInAccountCurrency: 282.78 })).toBe(282.78)
        expect(pluggyAmountInAccountCurrency({ amount: -100, currencyCode: 'usd', amountInAccountCurrency: -512.4 })).toBe(-512.4)
    })

    it('compra em reais ou sem conversão: o amount de sempre', () => {
        expect(pluggyAmountInAccountCurrency({ amount: 89.9, currencyCode: 'BRL', amountInAccountCurrency: null })).toBe(89.9)
        expect(pluggyAmountInAccountCurrency({ amount: 89.9 })).toBe(89.9)
        expect(pluggyAmountInAccountCurrency({ amount: 40, currencyCode: 'USD', amountInAccountCurrency: null })).toBe(40)
    })
})

