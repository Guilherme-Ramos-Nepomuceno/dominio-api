import { normalizeName } from './category-groups'

// Mapa padrão "categoria da Pluggy → nomes de categoria da conta" (em ordem
// de preferência), usado quando a pessoa ainda não confirmou nenhuma linha da
// fila com aquela categoria da Pluggy (aí vale o PluggyCategoryMap aprendido).
// Nome como a Pluggy manda; a comparação é sempre pelo nome normalizado.
const DEFAULTS: Array<[string, string[]]> = [
    ['Food and drinks', ['alimentacao', 'restaurantes', 'restaurante', 'mercado', 'supermercado']],
    ['Groceries', ['mercado', 'supermercado', 'alimentacao']],
    ['Supermarkets', ['mercado', 'supermercado', 'alimentacao']],
    ['Eating out', ['restaurantes', 'restaurante', 'alimentacao']],
    ['Restaurants', ['restaurantes', 'restaurante', 'alimentacao']],
    ['Food delivery', ['delivery', 'alimentacao', 'restaurantes']],
    ['Transportation', ['transporte']],
    ['Taxi and ride-hailing', ['transporte', 'uber', 'mobilidade']],
    ['Public transportation', ['transporte']],
    ['Gas stations', ['combustivel', 'transporte']],
    ['Parking', ['transporte']],
    ['Tolls', ['transporte']],
    ['Housing', ['moradia', 'casa']],
    ['Rent', ['aluguel', 'moradia']],
    ['Utilities', ['contas', 'moradia']],
    ['Electricity', ['luz', 'contas', 'moradia']],
    ['Water', ['agua', 'contas', 'moradia']],
    ['Telecommunications', ['contas', 'internet', 'telefone']],
    ['Internet', ['internet', 'contas']],
    ['Health', ['saude']],
    ['Pharmacy', ['farmacia', 'saude']],
    ['Healthcare', ['saude']],
    ['Gyms and fitness centers', ['academia', 'saude']],
    ['Entertainment', ['lazer', 'entretenimento']],
    ['Leisure', ['lazer']],
    ['Digital services', ['assinaturas', 'streaming', 'lazer']],
    ['Streaming', ['assinaturas', 'streaming', 'lazer']],
    ['Video streaming', ['assinaturas', 'streaming', 'lazer']],
    ['Music streaming', ['assinaturas', 'streaming', 'lazer']],
    ['Education', ['educacao']],
    ['Shopping', ['compras']],
    ['Clothing', ['vestuario', 'roupas', 'compras']],
    ['Online shopping', ['compras']],
    ['Travel', ['viagem', 'viagens', 'lazer']],
    ['Pets', ['pet', 'pets']],
]

export function normalizePluggyCategory(value: string): string {
    return normalizeName(value.replace(/-/g, ' '))
}

const BY_NORMALIZED = new Map(DEFAULTS.map(([name, names]) => [normalizePluggyCategory(name), names]))

export function defaultNamesForPluggyCategory(pluggyCategory: string | null | undefined): string[] {
    if (!pluggyCategory) return []
    return BY_NORMALIZED.get(normalizePluggyCategory(pluggyCategory)) ?? []
}

export const DEFAULT_PLUGGY_CATEGORIES: string[] = DEFAULTS.map(([name]) => name)
