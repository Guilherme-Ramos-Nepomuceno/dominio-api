import { GroupKind } from '@prisma/client'

// Nome sem acento, minúsculo e com espaços simples — base de comparação de
// nomes de categoria (o usuário escreve "Alimentação", "alimentacao", "ALIMENTAÇÃO").
export function normalizeName(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9&]+/g, ' ')
        .trim()
}

export const DEFAULT_GROUPS: Array<{ kind: GroupKind; name: string; order: number; countsInWeeklyLimit: boolean }> = [
    { kind: 'ESSENTIALS', name: 'Essenciais', order: 0, countsInWeeklyLimit: true },
    { kind: 'LIFESTYLE', name: 'Estilo de vida', order: 1, countsInWeeklyLimit: true },
    { kind: 'WISHES', name: 'Desejos', order: 2, countsInWeeklyLimit: false },
    { kind: 'FUTURE', name: 'Futuro', order: 3, countsInWeeklyLimit: false },
]

const ESSENTIAL_KEYWORDS = [
    'moradia', 'aluguel', 'mercado', 'supermercado', 'alimentacao', 'transporte', 'combustivel',
    'saude', 'farmacia', 'educacao', 'contas', 'luz', 'agua', 'internet', 'condominio',
]
const FUTURE_KEYWORDS = ['investimento', 'poupanca', 'reserva']

// Grupo padrão de uma categoria de despesa pelo nome: alguma palavra do nome
// começa com uma das palavras-chave ("Investimentos" → investimento, "Saúde e
// bem-estar" → saude). Sem match, vai pra Estilo de vida.
export function defaultKindForCategoryName(name: string): GroupKind {
    const words = normalizeName(name).split(' ').filter(Boolean)
    const matches = (keywords: string[]) => words.some((w) => keywords.some((k) => w.startsWith(k)))
    if (matches(FUTURE_KEYWORDS)) return 'FUTURE'
    if (matches(ESSENTIAL_KEYWORDS)) return 'ESSENTIALS'
    return 'LIFESTYLE'
}
