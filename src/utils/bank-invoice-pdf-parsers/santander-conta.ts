import { ParsedOfxTransaction } from '../ofx-parser'
import { PdfLine } from '../pdf-text-extractor'
import { parseBrNumber, buildPdfExternalId } from './common'

// Extrato de conta do Santander (Extrato Consolidado Inteligente): o mais
// irregular dos que suportamos. Cada lançamento se espalha por até 3 linhas
// de texto que não vêm juntas: uma linha "rótulo" genérico (ex: "DEBITO VISA
// ELECTRON BRASIL", às vezes com uma data que só marca troca de dia, não a
// data real), depois o número do documento + valor, e só depois a linha com
// a data real e o nome de quem recebeu/pagou (ex: "01/08 JoaoCarlosDaSi") —
// que pode vir sozinha ou já grudada com o valor na mesma linha. A regra que
// junta tudo certo: cada valor fecha o lançamento ANTERIOR (usando a
// primeira linha-texto que veio depois dele como descrição real) e abre um
// novo lançamento pendente pra ser fechado pelo próximo valor.
//
// Só processamos a partir da linha "Movimentação" — tudo antes é resumo
// (saldo, totais por categoria) que teria número parecido com valor de
// lançamento. Paramos antes de "Saldos por Período", tabela de saldos
// diários (não lançamentos).

const MONEY_RE = /(\d[\d.]*,\d{2})(-)?/
const DATE_TOKEN_RE = /\b(\d{2})\/(\d{2})\b/
const LEADING_DATE_RE = /^\d{2}\/\d{2}\s+/
const PERIODO_RE = /^periodo:/i
const SALDO_EM_RE = /^saldo em\b/i
const STOP_RE = /saldos por per[ií]odo/i
const MOVIMENTACAO_RE = /movimenta[cç][ãa]o/i
// Cabeçalho/rodapé que se repete em toda página — não é lançamento, mas
// puro texto teria uma data (ex: "27/11/2024") ou viraria uma "descrição"
// lixo se não for descartado explicitamente.
const BOILERPLATE_RE = /xtrato_p\s*f|alp_uy|p\s*agina\s*:\s*\d|extrato consolidado inteligente|^[a-zçã]+\/\d{4}$/i

const MONTH_FULL: Record<string, number> = {
    janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
    julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
}

function normalizeMonthFull(raw: string): number | null {
    const key = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    return MONTH_FULL[key] ?? null
}

function extractReferenceMonthYear(lines: PdfLine[]): { month: number; year: number } {
    for (const line of lines) {
        const m = line.text.trim().match(/^([a-zçã]+)\/(\d{4})$/i)
        if (!m) continue
        const month = normalizeMonthFull(m[1])
        if (month) return { month, year: Number(m[2]) }
    }
    const now = new Date()
    return { month: now.getMonth() + 1, year: now.getFullYear() }
}

export function isSantanderConta(fullText: string): boolean {
    return /extrato consolidado inteligente/i.test(fullText) && /movimenta[cç][ãa]o/i.test(fullText)
}

interface PendingTransaction {
    date: Date
    description: string
    amount: number
    isDebit: boolean
}

export function parseSantanderConta(lines: PdfLine[]): ParsedOfxTransaction[] {
    const reference = extractReferenceMonthYear(lines)
    const transactions: ParsedOfxTransaction[] = []

    const dateFromToken = (m: RegExpMatchArray): Date => {
        const day = Number(m[1])
        const month = Number(m[2])
        // "27/11/2024" residual de rodapé nunca teria mês igual ao mês de
        // referência do extrato — normalizeMonthFull cuida do virada de ano
        // (extrato de janeiro citando um lançamento de dezembro anterior).
        const year = month === reference.month
            ? reference.year
            : reference.month === 1
                ? reference.year - 1
                : reference.year
        return new Date(year, month - 1, day, 12, 0, 0)
    }

    let started = false
    let currentDate: Date | null = null
    let labelBuffer = ''
    let skipNextMoney = false
    let rowIndex = 0

    let pending: PendingTransaction | null = null
    let pendingConsumedContinuation = false
    let realDescParts: string[] = []

    const flushPending = () => {
        if (!pending) return
        const description = realDescParts.join(' ').trim() || pending.description
        if (!Number.isNaN(pending.amount) && pending.amount !== 0) {
            rowIndex++
            transactions.push({
                externalId: buildPdfExternalId('santander-conta', rowIndex, pending.date.getTime(), pending.amount, description),
                date: pending.date,
                amount: pending.amount,
                type: pending.isDebit ? 'EXPENSE' : 'INCOME',
                rawDescription: description || 'Transação importada',
            })
        }
        pending = null
        pendingConsumedContinuation = false
        realDescParts = []
    }

    for (const rawLine of lines) {
        const text = rawLine.text.trim()
        if (!text) continue

        if (!started) {
            if (MOVIMENTACAO_RE.test(text)) started = true
            continue
        }

        if (STOP_RE.test(text)) break
        if (BOILERPLATE_RE.test(text)) continue

        if (SALDO_EM_RE.test(text)) {
            flushPending()
            labelBuffer = ''
            skipNextMoney = true
            continue
        }

        if (PERIODO_RE.test(text)) continue

        const dateToken = text.match(DATE_TOKEN_RE)
        const lineDate = dateToken ? dateFromToken(dateToken) : null

        const moneyMatch = text.match(MONEY_RE)
        if (moneyMatch) {
            if (skipNextMoney) {
                skipNextMoney = false
                continue
            }

            // Um valor sempre fecha o lançamento pendente anterior — a
            // descrição real dele já foi (ou não) capturada como a primeira
            // linha-texto que veio depois que ele foi aberto.
            flushPending()

            let leftover = text.slice(0, moneyMatch.index ?? 0).trim()
            leftover = leftover.replace(LEADING_DATE_RE, '').replace(/^-+$/, '').replace(/\s*-+$/, '').trim()
            const description = leftover && !/^\d+$/.test(leftover) ? leftover : labelBuffer
            labelBuffer = ''

            const amount = parseBrNumber(moneyMatch[1])
            const isDebit = !!moneyMatch[2]
            const date = lineDate ?? currentDate
            if (lineDate) currentDate = lineDate

            if (date) pending = { date, description, amount, isDebit }
            continue
        }

        if (lineDate) currentDate = lineDate
        const cleaned = text.replace(LEADING_DATE_RE, '').trim()
        // Doc puro ou CNPJ do pagador (comum logo depois de "CREDITO DE
        // SALARIO"/PIX) não é uma descrição melhor que o rótulo genérico já
        // capturado — ignora em vez de substituir por um número sem sentido.
        if (!cleaned || /^\d+$/.test(cleaned) || /^cnpj\b/i.test(cleaned)) continue

        if (pending && !pendingConsumedContinuation) {
            // Só a PRIMEIRA linha-texto depois de um valor é a descrição real
            // desse lançamento — uma segunda linha-texto é o rótulo do
            // PRÓXIMO lançamento (ex: "DEBITO VISA ELECTRON BRASIL" de novo),
            // não mais texto sobre este.
            if (lineDate) pending.date = lineDate
            realDescParts.push(cleaned)
            pendingConsumedContinuation = true
        } else {
            labelBuffer = `${labelBuffer} ${cleaned}`.trim()
        }
    }

    flushPending()

    return transactions
}
