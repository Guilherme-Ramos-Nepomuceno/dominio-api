import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId } from './common'

// Extrato de conta do Inter: o mais simples dos que suportamos — cada dia
// tem um cabeçalho "DD de mês de AAAA Saldo do dia: ...", e cada lançamento
// cabe numa linha só: 'Rótulo: "descrição" [-]R$ valor [-]R$ saldo'. O sinal
// (presença do "-" antes do R$ do valor da transação) já diz se é
// entrada ou saída — não precisa inferir do rótulo.

const DAY_HEADER_RE = /^(\d{1,2})\s+de\s+([a-zçã]+)\s+de\s+(\d{4})\b/i
const ROW_RE = /^(.+?):\s*"([^"]*)"\s+(-)?R\$\s*([\d.,]+)\s+-?R\$\s*[\d.,]+$/

const MONTH_FULL: Record<string, number> = {
    janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
    julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
}

function normalizeMonthFull(raw: string): number | null {
    const key = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    return MONTH_FULL[key] ?? null
}

export function isInterConta(fullText: string): boolean {
    return /banco inter/i.test(fullText) && /saldo dispon[ií]vel/i.test(fullText) && /saldo do dia/i.test(fullText)
}

export function parseInterConta(lines: PdfLine[]): ParsedOfxTransaction[] {
    const transactions: ParsedOfxTransaction[] = []
    let currentDate: Date | null = null
    let rowIndex = 0

    for (const line of lines) {
        const text = line.text.trim()
        if (!text) continue

        const dayMatch = text.match(DAY_HEADER_RE)
        if (dayMatch) {
            const month = normalizeMonthFull(dayMatch[2])
            if (month) currentDate = new Date(Number(dayMatch[3]), month - 1, Number(dayMatch[1]), 12, 0, 0)
            continue
        }

        if (!currentDate) continue

        const rowMatch = text.match(ROW_RE)
        if (!rowMatch) continue

        const [, label, description, isDebit, rawAmount] = rowMatch
        const amount = parseBrNumber(rawAmount)
        if (Number.isNaN(amount) || amount === 0) continue

        rowIndex++
        transactions.push({
            externalId: buildPdfExternalId('inter-conta', rowIndex, currentDate.getTime(), rawAmount, label, description),
            date: currentDate,
            amount,
            type: isDebit ? 'EXPENSE' : 'INCOME',
            rawDescription: description ? `${label}: ${description}` : label,
        })
    }

    return transactions
}
