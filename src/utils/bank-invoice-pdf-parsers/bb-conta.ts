import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId } from './common'

// Extrato de conta do Banco do Brasil: o "tipo" do lançamento (Pix, Cobrança
// de Juros, Pagamento de Boleto...) vem numa linha ANTES da linha de
// data/lote/documento/valor — não depois, como pareceria lendo o extrato de
// cima a baixo. O detalhe extra (nome de quem recebeu/pagou, com "DD/MM
// HH:MM" na frente) às vezes vem colado na MESMA linha da data/valor (a
// extração agrupa por proximidade vertical, e o texto curto cabe na mesma
// altura), às vezes numa ou mais linhas separadas logo depois. Confirmado
// direto no log de extração real do PDF (não é suposição).

const DATE_LINE_RE = /^(\d{2})\/(\d{2})\/(\d{4})\s+(.*)$/
const AMOUNT_RE = /([\d.]+,\d{2})\s*\(([+-])\)/
const SALDO_MARKER_RE = /^(saldo anterior|saldo do dia|s\s*a\s*l\s*d\s*o)\b/i
const END_OF_TABLE_RE = /informa[cç][õo]es adicionais/i
// "DD/MM HH:MM" (ou só "DD/MM") no detalhe do lançamento é só o horário —
// já temos a data certa na própria linha da transação, não serve de título.
const DATE_TIME_PREFIX_RE = /^\d{2}\/\d{2}(?:\s+\d{2}:\d{2})?\s*/
// Tipos de lançamento conhecidos do extrato do BB — aparecem numa linha
// própria ANTES da linha de data/valor da transação que descrevem.
const KNOWN_LABEL_RE = /^(pix\s*-\s*(recebido|enviado)|pagamento de boleto|compra com cart[aã]o|cobran[cç]a de (juros|i\.?o\.?f\.?)|ted\s*-?\s*(recebida|enviada)|doc\s*-?\s*(recebido|enviado)|transfer[eê]ncia|dep[oó]sito|saque|tarifa|aplica[cç][aã]o financeira|resgate|estorno|cr[eé]dito de sal[aá]rio)/i

function stripDateTimePrefix(text: string): string {
    return text.replace(DATE_TIME_PREFIX_RE, '').trim()
}

export function isBbConta(fullText: string): boolean {
    return /extrato de conta corrente/i.test(fullText) && /dia\s+lote\s+documento\s+hist[oó]rico\s+valor/i.test(fullText)
}

export function parseBbConta(lines: PdfLine[]): ParsedOfxTransaction[] {
    const transactions: ParsedOfxTransaction[] = []
    let rowIndex = 0
    // Rótulo(s) já lido(s) antes da próxima linha de data/valor — pertence à
    // PRÓXIMA transação, ainda não à atual (pending).
    let labelBuffer = ''

    let pending: { day: number; month: number; year: number; amount: number; type: 'INCOME' | 'EXPENSE'; description: string } | null = null

    const flush = () => {
        if (!pending) return
        const { day, month, year, amount, type, description } = pending
        pending = null
        if (Number.isNaN(amount) || amount === 0) return
        rowIndex++
        transactions.push({
            externalId: buildPdfExternalId('bb-conta', rowIndex, day, month, year, amount, description),
            date: new Date(year, month - 1, day, 12, 0, 0),
            amount: Math.abs(amount),
            type,
            rawDescription: description.trim() || 'Transação importada',
        })
    }

    for (const line of lines) {
        const text = line.text.trim()
        if (!text) continue

        if (END_OF_TABLE_RE.test(text)) {
            flush()
            break
        }

        const dateMatch = text.match(DATE_LINE_RE)
        if (dateMatch) {
            flush()
            const [, dd, mm, yyyy, rest] = dateMatch
            if (SALDO_MARKER_RE.test(rest)) {
                labelBuffer = ''
                continue
            }

            const amountMatch = rest.match(AMOUNT_RE)
            if (!amountMatch) {
                labelBuffer = ''
                continue
            }

            const amount = parseBrNumber(amountMatch[1])
            const type: 'INCOME' | 'EXPENSE' = amountMatch[2] === '+' ? 'INCOME' : 'EXPENSE'
            // Lote/documento (tokens só numéricos) no início são descartados;
            // "DD/MM HH:MM" pode vir colado logo depois deles quando o
            // detalhe do lançamento cabe na mesma linha da data/valor.
            const before = stripDateTimePrefix(rest.slice(0, amountMatch.index ?? 0).replace(/^(?:\d+\s+)+/, '').trim())
            const after = rest.slice((amountMatch.index ?? 0) + amountMatch[0].length).trim()
            const description = [labelBuffer, before, after].filter(Boolean).join(' ')
            labelBuffer = ''

            pending = { day: Number(dd), month: Number(mm), year: Number(yyyy), amount, type, description }
            continue
        }

        if (SALDO_MARKER_RE.test(text)) {
            flush()
            labelBuffer = ''
            continue
        }

        if (KNOWN_LABEL_RE.test(text)) {
            // Rótulo da PRÓXIMA transação — fecha a atual antes de começar a
            // acumular o rótulo de depois.
            flush()
            labelBuffer = `${labelBuffer} ${text}`.trim()
            continue
        }

        if (pending) {
            pending.description = `${pending.description} ${stripDateTimePrefix(text)}`.trim()
        } else {
            labelBuffer = `${labelBuffer} ${text}`.trim()
        }
    }

    flush()

    return transactions
}
