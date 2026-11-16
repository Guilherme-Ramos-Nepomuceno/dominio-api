// "Essa pendência já foi paga?" — casa uma conta a pagar/receber (Transaction
// PENDING) com o lançamento do banco que é o pagamento dela.
//
// O nome quase nunca bate: a pendência é o nome que a pessoa deu ("Produto
// caixa", "Itbi") e o banco escreve o que quiser ("PREV CAIXA", "PAG BOLETO
// CONSTRUTORA MODELO..."). O sinal forte é outro: MESMA CONTA + MESMO VALOR + DATA
// PERTO DO VENCIMENTO. O nome só ajuda a desempatar ou a aceitar um valor um
// pouco diferente (conta de luz que varia).
//
// Só sugere — a pessoa sempre confirma antes de qualquer baixa.

import { descriptionsLooselyMatch } from './description-match'

export const PAYMENT_MATCH_WINDOW_DAYS = 5
// Pendência sem conta definida: só valor exato bem perto do vencimento (ou
// nome parecido) — sem a conta, valor sozinho casaria coisa sem relação.
const NO_CARD_EXACT_WINDOW_DAYS = 2
// Com nome parecido, aceita valor até 15% diferente (contas de consumo).
const NAME_AMOUNT_TOLERANCE = 0.15
const EXACT_TOLERANCE = 0.005
const DAY_MS = 24 * 60 * 60 * 1000

export interface PendingBill {
    id: string
    description: string
    amount: number
    date: Date
    type: 'INCOME' | 'EXPENSE'
    cardId: string | null
}

export interface BankPayment {
    id: string
    description: string
    originalDescription?: string | null
    amount: number
    date: Date
    type: 'INCOME' | 'EXPENSE'
    cardId: string | null
}

function dayDiff(a: Date, b: Date): number {
    const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
    const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
    return Math.abs(da - db) / DAY_MS
}

// Pontuação do par (maior = melhor), ou null se não é candidato.
export function scorePaymentMatch(pending: PendingBill, payment: BankPayment): number | null {
    if (pending.type !== payment.type) return null
    if (pending.cardId && payment.cardId !== pending.cardId) return null

    const days = dayDiff(pending.date, payment.date)
    if (days > PAYMENT_MATCH_WINDOW_DAYS) return null

    const exact = Math.abs(pending.amount - payment.amount) <= EXACT_TOLERANCE
    const nameMatch =
        descriptionsLooselyMatch(pending.description, payment.description) ||
        (!!payment.originalDescription && descriptionsLooselyMatch(pending.description, payment.originalDescription))

    if (!exact) {
        if (!nameMatch || pending.amount <= 0) return null
        if (Math.abs(pending.amount - payment.amount) / pending.amount > NAME_AMOUNT_TOLERANCE) return null
    }
    if (!pending.cardId && !nameMatch && days > NO_CARD_EXACT_WINDOW_DAYS) return null

    // Valor exato pesa mais que nome; conta definida e data perto desempatam.
    return (exact ? 100 : 0) + (nameMatch ? 50 : 0) + (pending.cardId ? 10 : 0) + (PAYMENT_MATCH_WINDOW_DAYS - days)
}

// Melhor lançamento do banco para UMA pendência (usado no sync, linha a linha).
export function findBestPaymentForPending<T extends BankPayment>(pending: PendingBill, payments: T[]): T | null {
    let best: T | null = null
    let bestScore = -Infinity
    for (const payment of payments) {
        const score = scorePaymentMatch(pending, payment)
        if (score !== null && score > bestScore) {
            best = payment
            bestScore = score
        }
    }
    return best
}

// Melhor pendência para UM lançamento do banco (usado no sync, linha a linha).
export function findBestPendingForPayment<T extends PendingBill>(payment: BankPayment, pendings: T[]): T | null {
    let best: T | null = null
    let bestScore = -Infinity
    for (const pending of pendings) {
        const score = scorePaymentMatch(pending, payment)
        if (score !== null && score > bestScore) {
            best = pending
            bestScore = score
        }
    }
    return best
}

// Pareia várias pendências com vários lançamentos, um pra um: os pares mais
// fortes primeiro, cada lado usado uma vez só (duas parcelas de R$ 150 em
// meses seguidos não disputam o mesmo pagamento). `dismissed` = pares que a
// pessoa já disse que não são ("pendênciaId:lançamentoId").
export function pairPendingPayments(
    pendings: PendingBill[],
    payments: BankPayment[],
    dismissed: Set<string> = new Set(),
): Array<{ pendingId: string; paymentId: string }> {
    const candidates: Array<{ pendingId: string; paymentId: string; score: number }> = []
    for (const pending of pendings) {
        for (const payment of payments) {
            if (dismissed.has(`${pending.id}:${payment.id}`)) continue
            const score = scorePaymentMatch(pending, payment)
            if (score !== null) candidates.push({ pendingId: pending.id, paymentId: payment.id, score })
        }
    }
    candidates.sort((a, b) => b.score - a.score)

    const usedPending = new Set<string>()
    const usedPayment = new Set<string>()
    const result: Array<{ pendingId: string; paymentId: string }> = []
    for (const c of candidates) {
        if (usedPending.has(c.pendingId) || usedPayment.has(c.paymentId)) continue
        usedPending.add(c.pendingId)
        usedPayment.add(c.paymentId)
        result.push({ pendingId: c.pendingId, paymentId: c.paymentId })
    }
    return result
}
