import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId } from './common'

// Extrato de conta corrente do Itaú: uma linha por lançamento, "DD/MM/AAAA
// <descrição> valor" — linhas "SALDO DO DIA" são só marcador de saldo (repete
// a cada corte de dia), não é uma transação de verdade.
//
// Nota: "FATURA PAGA CARTAO ..." aqui é o pagamento saindo da CONTA — dinheiro
// realmente saiu, é uma despesa de verdade (diferente do que fazemos nos
// parsers de fatura de cartão, onde o mesmo tipo de linha é só um "zeramento"
// de saldo e é ignorada).

const ROW_RE = /^(\d{2})\/(\d{2})\/(\d{4})\s+(.+?)\s+(-?[\d.,]+)$/
const SKIP_DESCRIPTION_RE = /^saldo do dia$/i

export function isItauConta(fullText: string): boolean {
    return /itau\.com\.br/i.test(fullText) && /extrato conta/i.test(fullText)
}

export function parseItauConta(lines: PdfLine[]): ParsedOfxTransaction[] {
    const transactions: ParsedOfxTransaction[] = []
    let rowIndex = 0

    for (const line of lines) {
        const text = line.text.trim()
        const match = text.match(ROW_RE)
        if (!match) continue

        const [, day, month, year, rawDescription, rawAmount] = match
        if (SKIP_DESCRIPTION_RE.test(rawDescription.trim())) continue

        const amount = parseBrNumber(rawAmount)
        if (Number.isNaN(amount) || amount === 0) continue

        rowIndex++
        const date = new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0)

        transactions.push({
            externalId: buildPdfExternalId('itau-conta', rowIndex, day, month, year, rawAmount, rawDescription),
            date,
            amount: Math.abs(amount),
            type: amount < 0 ? 'EXPENSE' : 'INCOME',
            rawDescription: rawDescription.trim(),
        })
    }

    return transactions
}
