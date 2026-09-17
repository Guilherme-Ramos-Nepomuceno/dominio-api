import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId, normalizeMonthAbbr } from './common'

// Fatura do Nubank: uma linha por compra, "DD MMM •••• NNNN <descrição> R$
// valor". A seção "Pagamentos e Financiamentos" (pagamentos e parcelamentos
// de saldo, não compras novas) vem sempre depois da lista de compras — a
// partir dela, para de processar.

const ROW_RE = /^(\d{1,2})\s+([A-Za-zçÇãÃ]{3})\s+[•.]{2,}\s*\d{2,4}\s+(.+?)\s+R\$\s*(-?[\d.,]+)$/
const PAYMENTS_SECTION_RE = /^pagamentos e financiamentos/i

function extractReferenceYear(lines: PdfLine[]): number {
    for (const line of lines) {
        const m = line.text.match(/Data de vencimento:\s*\d{1,2}\s+[A-Za-zçÇãÃ]{3}\s+(\d{4})/i)
        if (m) return Number(m[1])
    }
    return new Date().getFullYear()
}

export function isNubankFatura(fullText: string): boolean {
    return /nu pagamentos s\.a\.|nubank\.com\.br/i.test(fullText) && /fatura/i.test(fullText)
}

export function parseNubankFatura(lines: PdfLine[]): ParsedOfxTransaction[] {
    const referenceYear = extractReferenceYear(lines)
    const transactions: ParsedOfxTransaction[] = []
    let rowIndex = 0
    let inPaymentsSection = false

    for (const line of lines) {
        const text = line.text.trim()
        if (!text) continue

        if (PAYMENTS_SECTION_RE.test(text)) {
            inPaymentsSection = true
            continue
        }
        if (inPaymentsSection) continue

        const match = text.match(ROW_RE)
        if (!match) continue

        const [, day, monthAbbr, rawDescription, rawAmount] = match
        const month = normalizeMonthAbbr(monthAbbr)
        if (!month) continue

        const amount = parseBrNumber(rawAmount)
        if (Number.isNaN(amount) || amount <= 0) continue

        rowIndex++
        const date = new Date(referenceYear, month - 1, Number(day), 12, 0, 0)

        transactions.push({
            externalId: buildPdfExternalId('nubank-fatura', rowIndex, day, monthAbbr, rawAmount, rawDescription),
            date,
            amount,
            type: 'EXPENSE',
            rawDescription: rawDescription.trim(),
        })
    }

    return transactions
}
