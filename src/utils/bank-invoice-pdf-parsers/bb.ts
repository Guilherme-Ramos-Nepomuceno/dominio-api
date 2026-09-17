import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId } from './common'

// Fatura do Banco do Brasil (Ourocard): uma linha por lançamento, agrupada
// sob cabeçalhos de categoria ("Educação", "Lazer", "Serviços"...) sem coluna
// própria — o cabeçalho da categoria vira sugestão de categoria pro import.
// Parcela vem embutida no meio da descrição: "LOJA X PARC 03/12 CIDADE".

const ROW_RE = /^(\d{2})\/(\d{2})\s+(.+?)\s+[A-Z]{2}\s+R\$\s*(-?[\d.,]+)$/
const CATEGORY_HEADER_RE = /^[A-Za-zÀ-ú/çÇã ]+$/
// Categorias que sao, na verdade, pagamentos da fatura (nao compras) — nunca
// importar como despesa.
const SKIP_CATEGORIES = new Set(['pagamentos/créditos', 'pagamentos/creditos'])
const INSTALLMENT_RE = /\bPARC\s+(\d{1,2})\/(\d{1,2})\b/i

function extractReferenceYear(lines: PdfLine[]): number {
    for (const line of lines) {
        const m = line.text.match(/Fatura fechada em\s+\d{2}\/\d{2}\/(\d{4})/i)
        if (m) return Number(m[1])
    }
    for (const line of lines) {
        const m = line.text.match(/Vencimento\D*(\d{2})\/(\d{2})\/(\d{4})/i)
        if (m) return Number(m[3])
    }
    return new Date().getFullYear()
}

export function isBbFatura(fullText: string): boolean {
    // "banco do brasil" sozinho aparece até no extrato de conta (marca
    // d'água) — só conta como fatura se também falar de fatura.
    return /ourocard/i.test(fullText) || (/banco do brasil/i.test(fullText) && /fatura/i.test(fullText))
}

export function parseBbFatura(lines: PdfLine[]): ParsedOfxTransaction[] {
    const referenceYear = extractReferenceYear(lines)
    const transactions: ParsedOfxTransaction[] = []
    let currentCategory = ''
    let rowIndex = 0

    for (const line of lines) {
        const text = line.text.trim()
        if (!text) continue

        const rowMatch = text.match(ROW_RE)
        if (rowMatch) {
            rowIndex++
            const [, day, month, rawDescription, rawAmount] = rowMatch

            if (SKIP_CATEGORIES.has(currentCategory.toLowerCase())) continue

            const amount = parseBrNumber(rawAmount)
            if (Number.isNaN(amount) || amount === 0) continue

            const monthNum = Number(month)
            const date = new Date(referenceYear, monthNum - 1, Number(day), 12, 0, 0)

            const installmentMatch = rawDescription.match(INSTALLMENT_RE)
            const cleanDescription = installmentMatch
                ? rawDescription.replace(INSTALLMENT_RE, '').replace(/\s+/g, ' ').trim()
                : undefined

            transactions.push({
                externalId: buildPdfExternalId('bb-fatura', rowIndex, day, month, rawAmount, rawDescription),
                date,
                amount: Math.abs(amount),
                type: amount < 0 ? 'INCOME' : 'EXPENSE',
                rawDescription: rawDescription.trim(),
                cleanDescription,
                currentInstallment: installmentMatch ? Number(installmentMatch[1]) : undefined,
                installments: installmentMatch ? Number(installmentMatch[2]) : undefined,
            })
            continue
        }

        // Linha sem data nem valor, só letras/espaços curtos = cabeçalho de
        // categoria (ex: "Educação", "Lazer", "Pagamentos/Créditos").
        if (CATEGORY_HEADER_RE.test(text) && text.length < 40 && !/saldo fatura anterior/i.test(text)) {
            currentCategory = text
        }
    }

    return transactions
}
