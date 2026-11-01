import { normalizeName } from './category-groups'

// Mapa padrão "categoria da Pluggy → nomes de categoria da conta" (em ordem
// de preferência), usado quando a pessoa ainda não confirmou nenhuma linha da
// fila com aquela categoria da Pluggy (aí vale o PluggyCategoryMap aprendido).
// Chave = nome da Pluggy normalizado (minúsculo, sem acento/pontuação).
const DEFAULTS: Record<string, string[]> = {
    'food and drinks': ['alimentacao', 'restaurantes', 'restaurante', 'mercado', 'supermercado'],
    'groceries': ['mercado', 'supermercado', 'alimentacao'],
    'supermarkets': ['mercado', 'supermercado', 'alimentacao'],
    'eating out': ['restaurantes', 'restaurante', 'alimentacao'],
    'restaurants': ['restaurantes', 'restaurante', 'alimentacao'],
    'food delivery': ['delivery', 'alimentacao', 'restaurantes'],
    'transportation': ['transporte'],
    'taxi and ride hailing': ['transporte', 'uber', 'mobilidade'],
    'public transportation': ['transporte'],
    'gas stations': ['combustivel', 'transporte'],
    'parking': ['transporte'],
    'tolls': ['transporte'],
    'housing': ['moradia', 'casa'],
    'rent': ['aluguel', 'moradia'],
    'utilities': ['contas', 'moradia'],
    'electricity': ['luz', 'contas', 'moradia'],
    'water': ['agua', 'contas', 'moradia'],
    'telecommunications': ['contas', 'internet', 'telefone'],
    'internet': ['internet', 'contas'],
    'health': ['saude'],
    'pharmacy': ['farmacia', 'saude'],
    'healthcare': ['saude'],
    'gyms and fitness centers': ['academia', 'saude'],
    'entertainment': ['lazer', 'entretenimento'],
    'leisure': ['lazer'],
    'digital services': ['assinaturas', 'streaming', 'lazer'],
    'streaming': ['assinaturas', 'streaming', 'lazer'],
    'video streaming': ['assinaturas', 'streaming', 'lazer'],
    'music streaming': ['assinaturas', 'streaming', 'lazer'],
    'education': ['educacao'],
    'shopping': ['compras'],
    'clothing': ['vestuario', 'roupas', 'compras'],
    'online shopping': ['compras'],
    'travel': ['viagem', 'viagens', 'lazer'],
    'pets': ['pet', 'pets'],
}

export function normalizePluggyCategory(value: string): string {
    return normalizeName(value.replace(/-/g, ' '))
}

export function defaultNamesForPluggyCategory(pluggyCategory: string | null | undefined): string[] {
    if (!pluggyCategory) return []
    return DEFAULTS[normalizePluggyCategory(pluggyCategory)] ?? []
}

export const DEFAULT_PLUGGY_CATEGORIES = Object.keys(DEFAULTS)
