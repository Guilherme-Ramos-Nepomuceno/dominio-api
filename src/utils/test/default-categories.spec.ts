import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../default-categories'
import { defaultKindForCategoryName } from '../category-groups'

describe('DEFAULT_CATEGORIES', () => {
    it('as despesas do plano caem nos grupos certos pelo nome', () => {
        const kindOf = (name: string) => defaultKindForCategoryName(name)
        expect(['Moradia', 'Mercado', 'Transporte', 'Saúde', 'Contas da casa'].map(kindOf)).toEqual(Array(5).fill('ESSENTIALS'))
        expect(['Restaurantes e delivery', 'Lazer', 'Assinaturas', 'Compras'].map(kindOf)).toEqual(Array(4).fill('LIFESTYLE'))
        expect(kindOf('Investimento')).toBe('FUTURE')
        for (const name of ['Moradia', 'Mercado', 'Transporte', 'Saúde', 'Contas da casa', 'Restaurantes e delivery', 'Lazer', 'Assinaturas', 'Compras', 'Investimento']) {
            expect(DEFAULT_CATEGORIES.some((c) => c.name === name && c.type === 'EXPENSE')).toBe(true)
        }
    })
})
