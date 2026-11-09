import { describe, expect, it } from 'vitest'
import { momentInSaoPaulo, rankFrequentCategories } from '../frequent-categories'

describe('momentInSaoPaulo', () => {
    it('converte para o horário e o tipo de dia de São Paulo', () => {
        // Sábado 01:30 UTC = sexta 22:30 em São Paulo (dia útil).
        expect(momentInSaoPaulo(new Date('2026-10-31T01:30:00Z'))).toEqual({ hour: 22, weekend: false })
        // Domingo 15:00 UTC = domingo 12:00 em São Paulo.
        expect(momentInSaoPaulo(new Date('2026-11-01T15:00:00Z'))).toEqual({ hour: 12, weekend: true })
    })
})

describe('rankFrequentCategories', () => {
    // Terça, 12:30 em São Paulo.
    const now = new Date('2026-10-27T15:30:00Z')

    it('sem registro manual, vale a contagem simples', () => {
        const rows = [
            { categoryId: 'food', createdAt: new Date('2026-10-20T15:00:00Z') },
            { categoryId: 'market', createdAt: new Date('2026-10-18T12:00:00Z') },
            { categoryId: 'market', createdAt: new Date('2026-10-17T12:00:00Z') },
        ]
        expect(rankFrequentCategories(rows, now)).toEqual(['market', 'food'])
    })

    it('registro manual perto deste horário e no mesmo tipo de dia passa na frente', () => {
        const rows = [
            // Almoço em dia útil, registrado à mão: 2 vezes.
            { categoryId: 'food', createdAt: new Date('2026-10-20T15:10:00Z'), manual: true },
            { categoryId: 'food', createdAt: new Date('2026-10-21T16:00:00Z'), manual: true },
            // Mercado: mais vezes, mas à noite.
            ...[13, 14, 15, 16, 17].map((d) => ({ categoryId: 'market', createdAt: new Date(`2026-10-${d}T23:30:00Z`), manual: true })),
            // Importado ao meio-dia: a hora é da sincronização, não conta.
            ...[1, 2, 3].map((d) => ({ categoryId: 'fuel', createdAt: new Date(`2026-10-0${d}T15:00:00Z`), manual: false })),
        ]
        // food = 2 × (1+3+2) = 12; market = 5; fuel = 3.
        expect(rankFrequentCategories(rows, now)).toEqual(['food', 'market', 'fuel'])
    })

    it('mesmo horário no fim de semana pesa menos que num dia útil', () => {
        const rows = [
            { categoryId: 'bar', createdAt: new Date('2026-10-25T15:00:00Z'), manual: true }, // domingo 12h
            { categoryId: 'food', createdAt: new Date('2026-10-22T15:00:00Z'), manual: true }, // quinta 12h
        ]
        expect(rankFrequentCategories(rows, now)).toEqual(['food', 'bar'])
    })

    it('empate: a usada mais recentemente primeiro', () => {
        const rows = [
            { categoryId: 'a', createdAt: new Date('2026-10-01T03:00:00Z') },
            { categoryId: 'b', createdAt: new Date('2026-10-10T03:00:00Z') },
        ]
        expect(rankFrequentCategories(rows, now)).toEqual(['b', 'a'])
    })
})
