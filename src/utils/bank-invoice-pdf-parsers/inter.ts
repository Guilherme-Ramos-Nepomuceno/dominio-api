import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId, normalizeMonthAbbr } from './common'

// Fatura do Banco Inter: uma linha por lançamento, "DD de mmm. AAAA <desc> -
// [+ ]R$ valor" — linhas de pagamento têm um "+" antes do R$ e devem ser
// ignoradas (não são compra). Parcela vem como "(Parcela N de M)" na descrição.

const ROW_RE = /^(\d{1,2})\s+de\s+([a-zçã]{3})\.?\s+(\d{4})\s+(.+?)\s+-\s+(\+\s*)?R\$\s*([\d.,]+)$/i
const INSTALLMENT_RE = /\(Parcela\s+(\d{1,2})\s+de\s+(\d{1,2})\)/i

export function isInterFatura(fullText: string): boolean {
    return /banco inter s\/a|bancointer\.com\.br/i.test(fullText)
}

export function parseInterFatura(lines: PdfLine[]): ParsedOfxTransaction[] {
    const transactions: ParsedOfxTransaction[] = []
    let rowIndex = 0

    for (const line of lines) {
        const text = line.text.trim()
        const match = text.match(ROW_RE)
        if (!match) continue

        const [, day, monthAbbr, year, rawDescription, isCredit, rawAmount] = match
        const month = normalizeMonthAbbr(monthAbbr)
        if (!month) continue

        // "+ R$" = pagamento/crédito recebido na fatura — não é compra, pula.
        if (isCredit) continue

        const amount = parseBrNumber(rawAmount)
        if (Number.isNaN(amount) || amount === 0) continue

        rowIndex++
        const date = new Date(Number(year), month - 1, Number(day), 12, 0, 0)

        const installmentMatch = rawDescription.match(INSTALLMENT_RE)
        const cleanDescription = installmentMatch
            ? rawDescription.replace(INSTALLMENT_RE, '').replace(/\s+/g, ' ').trim()
            : undefined

        transactions.push({
            externalId: buildPdfExternalId('inter-fatura', rowIndex, day, monthAbbr, rawAmount, rawDescription),
            date,
            amount,
            type: 'EXPENSE',
            rawDescription: rawDescription.trim(),
            cleanDescription,
            currentInstallment: installmentMatch ? Number(installmentMatch[1]) : undefined,
            installments: installmentMatch ? Number(installmentMatch[2]) : undefined,
        })
    }

    return transactions
}
