// Termos genéricos: palavras que dizem COMO o dinheiro andou (pix, ted,
// recebido, pagamento...) ou por qual banco, mas não QUEM é. Não servem para
// juntar lançamentos — "PIX RECEBIDO JP ALMEIDA" e "TED RECEBIDA JP ALMEIDA"
// são da mesma pessoa; dois "PIX RECEBIDO" de pessoas diferentes não.
//
// A lista é por conta (Setting.genericTerms); null = a lista padrão abaixo.
// Usada no agrupamento de "A classificar" e nas sugestões de regra.

import { normalizeMerchantKey } from './merchant-key'

export const DEFAULT_GENERIC_TERMS = [
    'pix',
    'ted',
    'doc',
    'tev',
    'transferencia',
    'transf',
    'recebido',
    'recebida',
    'enviado',
    'enviada',
    'recebimento',
    'pagamento',
    'pgto',
    'boleto',
    'compra no debito',
    'compra no credito',
    'nu pagamentos',
    'nubank',
    'itau unibanco',
    'itau',
    'bradesco',
    'santander',
    'banco do brasil',
    'caixa economica federal',
    'banco inter',
    'c6 bank',
    'picpay',
    'mercado pago',
    'pagbank',
    'pagseguro',
]

export const GENERIC_TERMS_LIMIT = 100

// Conectivos que sobram nas pontas depois de tirar os termos ("pix enviado
// PARA jp almeida") — só nas pontas, pra não estragar "maria DA silva".
const EDGE_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'para', 'pra', 'pelo', 'pela', 'via', 'em', 'no', 'na', 'a', 'o', 'e'])

function stripAccents(text: string): string {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Forma comparável de um termo digitado pela pessoa.
export function normalizeTerm(term: string): string {
    return stripAccents(term.toLowerCase())
        .replace(/[^a-z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

// Lista da conta: a gravada (normalizada, sem repetidos) ou a padrão.
export function resolveGenericTerms(raw: unknown): string[] {
    if (!Array.isArray(raw)) return DEFAULT_GENERIC_TERMS
    const terms = raw.filter((t): t is string => typeof t === 'string').map(normalizeTerm).filter(Boolean)
    return Array.from(new Set(terms))
}

// Descrição inteira normalizada, sem escolher o pedaço antes/depois do "*"
// (o normalizeMerchantKey fica só com um lado).
export function normalizedFullText(description: string | null | undefined): string | null {
    if (!description) return null
    return normalizeMerchantKey(description.replace(/\*/g, ' '))
}

// O que sobra de um texto JÁ normalizado depois de tirar os termos genéricos
// (palavras inteiras, o mais longo primeiro). null = só tinha termo genérico.
export function stripGenericTerms(text: string | null | undefined, terms: string[]): string | null {
    if (!text) return null
    let tokens = text.split(' ').filter(Boolean)
    const termTokens = terms
        .map((t) => t.split(' ').filter(Boolean))
        .filter((t) => t.length > 0)
        .sort((a, b) => b.length - a.length)

    for (const term of termTokens) {
        const next: string[] = []
        for (let i = 0; i < tokens.length; ) {
            if (term.every((word, j) => tokens[i + j] === word)) {
                i += term.length
            } else {
                next.push(tokens[i])
                i++
            }
        }
        tokens = next
    }

    while (tokens.length > 0 && EDGE_STOPWORDS.has(tokens[0])) tokens.shift()
    while (tokens.length > 0 && EDGE_STOPWORDS.has(tokens[tokens.length - 1])) tokens.pop()

    const rest = tokens.join(' ')
    // Precisa de pelo menos 2 letras pra ser um nome.
    return (rest.match(/[a-z]/g) ?? []).length >= 2 ? rest : null
}

// Nomes que identificam o lançamento (sem termos genéricos), olhando a
// descrição que a pessoa vê e a original do banco — cada uma de dois jeitos:
// a chave de comerciante (que tira a maquininha antes do "*": "PAG*PADARIA X"
// e "EC*PADARIA X" = "padaria x") e o texto inteiro (que não perde o nome
// quando ele vem antes do "*").
export function identifyingNames(description: string | null | undefined, originalDescription: string | null | undefined, terms: string[]): string[] {
    const names: string[] = []
    for (const text of [description, originalDescription]) {
        if (!text) continue
        for (const normalized of [normalizeMerchantKey(text), normalizedFullText(text)]) {
            const name = stripGenericTerms(normalized, terms)
            if (name) names.push(name)
        }
    }
    return Array.from(new Set(names))
}
