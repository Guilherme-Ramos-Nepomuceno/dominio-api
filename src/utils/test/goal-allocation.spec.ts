import { describe, it, expect } from 'vitest'
import { Prisma } from '@prisma/client'
import { freeInSavings, sumAmounts, roundMoney, formatBRL } from '../goal-allocation'

describe('goal-allocation', () => {
    describe('sumAmounts', () => {
        it('soma valores Decimal sem erro de ponto flutuante', () => {
            const rows = [{ amount: new Prisma.Decimal('0.1') }, { amount: new Prisma.Decimal('0.2') }]
            expect(sumAmounts(rows)).toBe(0.3)
        })

        it('lista vazia soma zero', () => {
            expect(sumAmounts([])).toBe(0)
        })
    })

    describe('freeInSavings', () => {
        it('livre é o saldo menos o que outros objetivos já tiram', () => {
            expect(freeInSavings(1000, 350)).toBe(650)
        })

        it('nunca fica negativo quando o saldo caiu abaixo do alocado', () => {
            expect(freeInSavings(50, 120)).toBe(0)
        })

        it('aceita Decimal como saldo', () => {
            expect(freeInSavings(new Prisma.Decimal('200.50'), 0.5)).toBe(200)
        })
    })

    describe('roundMoney', () => {
        it('arredonda para centavos', () => {
            expect(roundMoney(10.004)).toBe(10)
            expect(roundMoney(10.006)).toBe(10.01)
        })
    })

    describe('formatBRL', () => {
        it('formata em reais', () => {
            expect(formatBRL(1234.5)).toMatch(/R\$\s?1\.234,50/)
        })
    })
})
