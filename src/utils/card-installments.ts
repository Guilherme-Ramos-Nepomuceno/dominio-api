// Parcelas no cartão ligado ao banco.
//
// 1. Parcela prevista: alguns bancos (o BB, pela Pluggy) só mandam a parcela
//    de uma compra antiga quando ela é lançada, no meio do ciclo. Até lá a
//    fatura aberta no app fica menor que a do banco, que já mostra todas.
//    Pela última parcela que chegou ("PARC 06/09" na fatura de novembro), a
//    07/09 cai na fatura seguinte, a 08/09 na outra, e assim por diante —
//    calculado na leitura, sem gravar nada: quando a parcela de verdade chega,
//    a prevista some sozinha.
//
// 2. "É a mesma compra?": parcela lançada à mão no cartão ligado ao banco e a
//    parcela que o banco mandou, na mesma fatura e com o mesmo valor (ou nome
//    parecido e valor perto). Só sugere — a pessoa confirma.

import { descriptionsLooselyMatch } from './description-match'

// Só com a palavra "parc"/"parcela": "05/09" sozinho no fim pode ser data.
const INSTALLMENT_RE = /\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i

export interface CardInstallment {
    base: string
    current: number
    total: number
}

export function parseCardInstallment(text: string | null | undefined): CardInstallment | null {
    if (!text) return null
    const match = text.match(INSTALLMENT_RE)
    if (!match) return null
    const current = Number(match[1])
    const total = Number(match[2])
    if (!current || !total || current > total || total > 48) return null
    const base = normalizeBase(text.slice(0, match.index) + ' ' + text.slice(match.index! + match[0].length))
    if (!base) return null
    return { base, current, total }
}

function normalizeBase(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
}

function pad2(n: number): string {
    return String(n).padStart(2, '0')
}

// Mesma compra parcelada = mesmo comerciante, mesmo número de parcelas e
// valor de parcela igual a centavos — o banco arredonda: R$ 482,90 em 3x vira
// 160,97 + 160,96 + 160,97 (GOL no BB). Duas passagens na mesma loja com
// valores diferentes (122,37 e 115,95) são séries diferentes.
export const SERIES_AMOUNT_TOLERANCE = 0.1

export function installmentSeriesKey(text: string | null | undefined): string | null {
    const parsed = parseCardInstallment(text)
    if (!parsed) return null
    return `${parsed.base}|${parsed.total}`
}

export function sameInstallmentSeries(
    a: { text: string | null | undefined; amount: number },
    b: { text: string | null | undefined; amount: number },
): boolean {
    const key = installmentSeriesKey(a.text)
    return !!key && key === installmentSeriesKey(b.text) && Math.abs(a.amount - b.amount) <= SERIES_AMOUNT_TOLERANCE + 1e-9
}

export interface BankCardRow {
    id: string
    description: string
    originalDescription: string | null
    amount: number
    invoiceYear: number
    invoiceMonth: number
}

export interface ProjectedInstallment {
    sourceTransactionId: string
    description: string
    amount: number
    currentInstallment: number
    installments: number
    year: number
    month: number
}

const monthIndex = (year: number, month: number) => year * 12 + (month - 1)

// Parcelas que o banco ainda não mandou e que caem na fatura `target`. Só
// prevê da fatura aberta em diante (`openFrom`): fatura fechada já tem o que o
// banco cobrou de fato.
export function projectInstallments(
    rows: BankCardRow[],
    target: { year: number; month: number },
    openFrom: { year: number; month: number },
): ProjectedInstallment[] {
    const targetIndex = monthIndex(target.year, target.month)
    if (targetIndex < monthIndex(openFrom.year, openFrom.month)) return []

    type Latest = { row: BankCardRow; parsed: CardInstallment; index: number; amount: number }
    const seriesByKey = new Map<string, Latest[]>()
    for (const row of rows) {
        const text = row.originalDescription ?? row.description
        const parsed = parseCardInstallment(text)
        if (!parsed) continue
        const key = `${parsed.base}|${parsed.total}`
        const index = monthIndex(row.invoiceYear, row.invoiceMonth)
        const list = seriesByKey.get(key) ?? []
        const current = list.find((s) => Math.abs(s.amount - row.amount) <= SERIES_AMOUNT_TOLERANCE + 1e-9)
        const entry = { row, parsed, index, amount: row.amount }
        if (!current) list.push(entry)
        else if (parsed.current > current.parsed.current || (parsed.current === current.parsed.current && index > current.index)) Object.assign(current, { row, parsed, index })
        seriesByKey.set(key, list)
    }

    const result: ProjectedInstallment[] = []
    for (const { row, parsed, index } of Array.from(seriesByKey.values()).flat()) {
        const ahead = targetIndex - index
        if (ahead < 1) continue
        const number = parsed.current + ahead
        if (number > parsed.total) continue
        result.push({
            sourceTransactionId: row.id,
            description: renumber(row.description, number, parsed.total),
            amount: row.amount,
            currentInstallment: number,
            installments: parsed.total,
            year: target.year,
            month: target.month,
        })
    }
    return result.sort((a, b) => a.description.localeCompare(b.description))
}

// "AMAZONMKTPLC* PARC 06/09 SANTO ANDRE" → "... PARC 07/09 ...". Nome dado
// pela pessoa (sem "PARC") fica como está — a tela mostra o número à parte.
function renumber(description: string, number: number, total: number): string {
    return description.replace(INSTALLMENT_RE, (match) => match.replace(/(\d{1,2})(\s*(?:\/|de)\s*)(\d{1,2})/i, `${pad2(number)}$2${pad2(total)}`))
}

// --- "É a mesma compra?" ---------------------------------------------------

export interface ManualCardRow {
    id: string
    description: string
    amount: number
    date: Date
    invoiceId: string
    // Raiz da série de parcelas lançada à mão (o próprio id se não é parcela).
    seriesRootId: string
    dismissed: string[]
    currentInstallment?: number | null
    installments?: number | null
}

export interface BankMatchRow {
    id: string
    description: string
    originalDescription: string | null
    amount: number
    date: Date
    invoiceId: string
}

// Valor "igual" com folga de centavos: a parcela à mão costuma ser o total
// dividido na mão (64,33 + 64,28...), e o banco arredonda diferente (64,29).
const NEAR_AMOUNT = 0.1
const NAME_AMOUNT_TOLERANCE = 0.15
const DAY_MS = 24 * 60 * 60 * 1000

export function bankSeriesDismissKey(bank: Pick<BankMatchRow, 'id' | 'originalDescription' | 'description'>): string {
    const key = installmentSeriesKey(bank.originalDescription ?? bank.description)
    return key ? `series:${key}` : bank.id
}

export function scoreManualBankMatch(manual: ManualCardRow, bank: BankMatchRow): number | null {
    if (manual.invoiceId !== bank.invoiceId) return null
    if (manual.dismissed.includes(bank.id) || manual.dismissed.includes(bankSeriesDismissKey(bank))) return null

    const diff = Math.abs(manual.amount - bank.amount)
    const nameMatch =
        descriptionsLooselyMatch(manual.description, bank.description) ||
        (!!bank.originalDescription && descriptionsLooselyMatch(manual.description, bank.originalDescription))
    const near = diff <= NEAR_AMOUNT
    if (!near && !(nameMatch && manual.amount > 0 && diff / manual.amount <= NAME_AMOUNT_TOLERANCE)) return null

    const days = Math.abs(manual.date.getTime() - bank.date.getTime()) / DAY_MS
    return (diff < 0.005 ? 100 : near ? 80 : 0) + (nameMatch ? 50 : 0) - Math.min(days, 40) / 4
}

export interface ManualBankPair {
    manualId: string
    bankId: string
}

// Um pra um, pares mais fortes primeiro. Uma sugestão por série lançada à
// mão (a mais antiga): juntar resolve a série inteira de uma vez.
export function pairManualWithBank(manuals: ManualCardRow[], banks: BankMatchRow[]): ManualBankPair[] {
    const candidates: Array<ManualBankPair & { score: number }> = []
    for (const manual of manuals) {
        for (const bank of banks) {
            const score = scoreManualBankMatch(manual, bank)
            if (score !== null) candidates.push({ manualId: manual.id, bankId: bank.id, score })
        }
    }
    candidates.sort((a, b) => b.score - a.score)

    const usedManual = new Set<string>()
    const usedBank = new Set<string>()
    const pairs: ManualBankPair[] = []
    for (const c of candidates) {
        if (usedManual.has(c.manualId) || usedBank.has(c.bankId)) continue
        usedManual.add(c.manualId)
        usedBank.add(c.bankId)
        pairs.push({ manualId: c.manualId, bankId: c.bankId })
    }

    const byId = new Map(manuals.map((m) => [m.id, m]))
    const firstPerSeries = new Map<string, ManualBankPair>()
    for (const pair of pairs) {
        const manual = byId.get(pair.manualId)!
        const current = firstPerSeries.get(manual.seriesRootId)
        if (!current || manual.date < byId.get(current.manualId)!.date) firstPerSeries.set(manual.seriesRootId, pair)
    }
    return Array.from(firstPerSeries.values())
}
