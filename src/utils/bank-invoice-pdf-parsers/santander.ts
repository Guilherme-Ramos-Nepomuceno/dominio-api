import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId } from './common'

// Fatura do Santander: uma linha por lançamento no "Detalhamento da Fatura",
// "[ícone] DD/MM <descrição> [N/M] valor" — o "ícone" antes da data (contact-
// less/parcela) às vezes vaza como um dígito solto no texto extraído, por
// isso é opcional e descartado. Quando existe, "N/M" é a parcela — numa
// coluna própria, não embutida no texto da descrição (mais limpo que os
// outros bancos).

const INSTALLMENT_ROW_RE = /^(?:\d+\s+)?(\d{2})\/(\d{2})\s+(.+?)\s+(\d{1,2})\/(\d{1,2})\s+(-?[\d.,]+)$/
const SIMPLE_ROW_RE = /^(?:\d+\s+)?(\d{2})\/(\d{2})\s+(.+?)\s+(-?[\d.,]+)$/
const SKIP_DESCRIPTION_RE = /pagamento de fatura/i

export function isSantanderFatura(fullText: string): boolean {
    return /banco santander \(brasil\)/i.test(fullText) && /fatura/i.test(fullText)
}

function extractReferenceYear(lines: PdfLine[]): number {
    for (const line of lines) {
        const m = line.text.match(/Vencimento\D*(\d{2})\/(\d{2})\/(\d{4})/i)
        if (m) return Number(m[3])
    }
    return new Date().getFullYear()
}

export function parseSantanderFatura(lines: PdfLine[]): ParsedOfxTransaction[] {
    const referenceYear = extractReferenceYear(lines)
    const transactions: ParsedOfxTransaction[] = []
    let rowIndex = 0

    for (const line of lines) {
        const text = line.text.trim()
        if (!text) continue

        const installmentMatch = text.match(INSTALLMENT_ROW_RE)
        const simpleMatch = !installmentMatch ? text.match(SIMPLE_ROW_RE) : null
        const match = installmentMatch ?? simpleMatch
        if (!match) continue

        const [, day, month, rawDescription] = match
        const rawAmount = match[match.length - 1]
        if (SKIP_DESCRIPTION_RE.test(rawDescription)) continue

        const amount = parseBrNumber(rawAmount)
        // Negativo aqui = pagamento/crédito na fatura, não é compra — pula.
        if (Number.isNaN(amount) || amount <= 0) continue

        rowIndex++
        const date = new Date(referenceYear, Number(month) - 1, Number(day), 12, 0, 0)

        transactions.push({
            externalId: buildPdfExternalId('santander-fatura', rowIndex, day, month, rawAmount, rawDescription),
            date,
            amount,
            type: 'EXPENSE',
            rawDescription: rawDescription.trim(),
            currentInstallment: installmentMatch ? Number(installmentMatch[4]) : undefined,
            installments: installmentMatch ? Number(installmentMatch[5]) : undefined,
        })
    }

    return transactions
}
