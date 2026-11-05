import { describe, it, expect } from 'vitest'
import { buildRuleSuggestions } from '../rule-suggestions'

const row = (merchantKey: string, categoryId: string, description = merchantKey) => ({ merchantKey, categoryId, description })
const opts = (over: Partial<{ ruleKeys: string[]; dismissedKeys: string[] }> = {}) => ({
    ruleKeys: new Set(over.ruleKeys ?? []),
    dismissedKeys: new Set(over.dismissedKeys ?? []),
    validCategoryIds: new Set(['mercado', 'transporte', 'lazer']),
})

describe('buildRuleSuggestions', () => {
    it('sugere comerciante classificado 2+ vezes sempre na mesma categoria, mais frequente primeiro', () => {
        const rows = [
            row('uber', 'transporte', 'Uber *Trip'),
            row('padaria', 'mercado'),
            row('uber', 'transporte'),
            row('padaria', 'mercado'),
            row('uber', 'transporte'),
            row('cinema', 'lazer'), // só uma vez
        ]
        expect(buildRuleSuggestions(rows, opts())).toEqual([
            { merchantKey: 'uber', categoryId: 'transporte', label: 'Uber *Trip', count: 3 },
            { merchantKey: 'padaria', categoryId: 'mercado', label: 'padaria', count: 2 },
        ])
    })

    it('ignora quem já tem regra, quem foi dispensado e quem mudou de categoria nas recentes', () => {
        const rows = [
            row('uber', 'transporte'),
            row('uber', 'transporte'),
            row('padaria', 'mercado'),
            row('padaria', 'mercado'),
            row('ifood', 'lazer'),
            row('ifood', 'mercado'),
        ]
        expect(buildRuleSuggestions(rows, opts({ ruleKeys: ['uber'], dismissedKeys: ['padaria'] }))).toEqual([])
    })

    it('ignora categoria que não existe mais', () => {
        expect(buildRuleSuggestions([row('x', 'apagada'), row('x', 'apagada')], opts())).toEqual([])
    })
})
