import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId, normalizeMonthAbbr } from './common'

// Extrato de conta do Nubank: o mais irregular dos que suportamos — cada dia
// começa com "DD MMM AAAA Total de entradas +X,XX", depois lista as entradas,
// "Total de saídas -X,XX", depois as saídas. Cada lançamento começa com um
// "tipo" conhecido ("Compra no débito", "Crédito em conta", "Transferência
// enviada pelo Pix"...). Transações simples cabem numa linha só; Pix costuma
// ter a descrição (destinatário/banco/agência/conta) espalhada em várias
// linhas, com o valor sozinho numa linha no final.

const DAY_HEADER_RE = /^(\d{1,2})\s+([A-Za-zçÇãÃ]{3})\s+(\d{4})\b/
// Exige vírgula + 2 casas decimais — valor em R$ sempre vem assim nesses
// extratos. Sem essa exigência, número de agência/conta (ex: "4321", "5678")
// no meio de uma descrição de Pix multi-linha seria lido como se fosse valor.
const BARE_NUMBER_RE = /^-?\d[\d.]*,\d{2}$/
const TRAILING_NUMBER_RE = /\s(-?\d[\d.]*,\d{2})$/
const TOTAL_LINE_RE = /^total de (entradas|saidas)/

const INCOME_PREFIXES = ['credito em conta', 'pix recebido', 'transferencia recebida pelo pix', 'transferencia recebida', 'valor adicionado na conta']
const EXPENSE_PREFIXES = ['compra no debito', 'compra no credito', 'transferencia enviada pelo pix', 'transferencia enviada', 'pix enviado', 'saque', 'pagamento de boleto']

function normalize(text: string): string {
    return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Remoção de acento/caixa preserva o comprimento da string (NFD só separa a
// marca combinante, não remove caractere base) — então o prefixo achado no
// texto normalizado pode ser cortado com segurança no texto original na
// mesma posição.
function matchType(text: string): { type: 'INCOME' | 'EXPENSE'; prefixLength: number } | null {
    const normalized = normalize(text)
    for (const p of INCOME_PREFIXES) if (normalized.startsWith(p)) return { type: 'INCOME', prefixLength: p.length }
    for (const p of EXPENSE_PREFIXES) if (normalized.startsWith(p)) return { type: 'EXPENSE', prefixLength: p.length }
    return null
}

export function isNubankConta(fullText: string): boolean {
    return /nu (pagamentos|financeira) s\.a\.|nubank\.com\.br/i.test(fullText) && /movimenta[cç][õo]es/i.test(fullText)
}

export function parseNubankConta(lines: PdfLine[]): ParsedOfxTransaction[] {
    const transactions: ParsedOfxTransaction[] = []
    let currentDate: Date | null = null
    let pending: { type: 'INCOME' | 'EXPENSE'; description: string } | null = null
    let rowIndex = 0

    const emit = (type: 'INCOME' | 'EXPENSE', description: string, rawAmount: string) => {
        const amount = parseBrNumber(rawAmount)
        if (Number.isNaN(amount) || amount === 0 || !currentDate) return
        rowIndex++
        transactions.push({
            externalId: buildPdfExternalId('nubank-conta', rowIndex, currentDate.getTime(), rawAmount, description),
            date: currentDate,
            amount: Math.abs(amount),
            type,
            rawDescription: description || 'Transação importada',
        })
    }

    for (const rawLine of lines) {
        const text = rawLine.text.trim()
        if (!text) continue

        const dayMatch = text.match(DAY_HEADER_RE)
        if (dayMatch) {
            const month = normalizeMonthAbbr(dayMatch[2])
            if (month) currentDate = new Date(Number(dayMatch[3]), month - 1, Number(dayMatch[1]), 12, 0, 0)
            pending = null
            continue
        }

        if (!currentDate) continue

        if (TOTAL_LINE_RE.test(normalize(text))) {
            pending = null
            continue
        }

        const matched = matchType(text)
        if (matched) {
            const prefixText = text.slice(0, matched.prefixLength).trim()
            const afterPrefix = text.slice(matched.prefixLength).trim()

            if (BARE_NUMBER_RE.test(afterPrefix)) {
                emit(matched.type, prefixText, afterPrefix)
                pending = null
                continue
            }

            const trailingMatch = afterPrefix.match(TRAILING_NUMBER_RE)
            if (trailingMatch) {
                const description = afterPrefix.slice(0, trailingMatch.index).trim() || prefixText
                emit(matched.type, description, trailingMatch[1])
                pending = null
                continue
            }

            // Sem valor nessa linha ainda — descrição continua nas próximas
            // linhas, valor vem sozinho mais pra frente (típico de Pix).
            pending = { type: matched.type, description: afterPrefix || prefixText }
            continue
        }

        if (pending) {
            if (BARE_NUMBER_RE.test(text)) {
                emit(pending.type, pending.description, text)
                pending = null
            } else {
                pending.description += ' ' + text
            }
        }
    }

    return transactions
}
