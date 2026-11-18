import { CommitmentKind, commitmentKind, isPlannableExpense, isPlannableIncome } from './expense-classification'
import { round2, startOfDay } from './plan-period'

// Cálculos puros do plano do mês (sem banco) — o PlanService só junta os
// dados e chama estas funções, pra que as regras fiquem testáveis isoladas.

export interface CommittedItem {
    transactionId: string
    description: string
    amount: number
    date: string
    kind: CommitmentKind
}

// Lançamento que já aconteceu (data até hoje): o que de fato saiu no mês,
// com o status pra mostrar se está pago ou ainda pendente.
export interface SpentItem {
    transactionId: string
    description: string
    amount: number
    date: string
    status: string
}

export interface CategorySpending {
    // Despesas comprometidas do período inteiro (inclusive as que ainda vão
    // acontecer) — recorrentes, parcelas e contas a pagar.
    committed: number
    committedItems: CommittedItem[]
    // Todas as despesas com data até hoje.
    spent: number
    // Só as não comprometidas, com data até hoje.
    spentVariable: number
    // Lançamentos já acontecidos (mesma base do `spent`), por data.
    spentItems: SpentItem[]
}

export const UNCATEGORIZED_KEY = '__uncategorized__'

function emptySpending(): CategorySpending {
    return { committed: 0, committedItems: [], spent: 0, spentVariable: 0, spentItems: [] }
}

// Agrupa as despesas do período por categoria (sem categoria em
// UNCATEGORIZED_KEY). `until` = fim do dia de hoje: o que tem data depois
// disso ainda não foi gasto, mas se for comprometido já conta no comprometido.
export function summarizeExpensesByCategory(transactions: any[], until: Date): Map<string, CategorySpending> {
    const result = new Map<string, CategorySpending>()
    const untilMs = until.getTime()

    for (const t of transactions) {
        if (!isPlannableExpense(t)) continue
        const key = t.categoryId ?? UNCATEGORIZED_KEY
        const entry = result.get(key) ?? emptySpending()
        const amount = Number(t.amount)
        const kind = commitmentKind(t)
        const happened = new Date(t.date).getTime() <= untilMs

        if (kind) {
            entry.committed += amount
            entry.committedItems.push({
                transactionId: t.id,
                description: t.description,
                amount: round2(amount),
                date: new Date(t.date).toISOString(),
                kind,
            })
        }
        if (happened) {
            entry.spent += amount
            if (!kind) entry.spentVariable += amount
            entry.spentItems.push({ transactionId: t.id, description: t.description, amount: round2(amount), date: new Date(t.date).toISOString(), status: t.status })
        }
        result.set(key, entry)
    }

    for (const entry of result.values()) {
        entry.committed = round2(entry.committed)
        entry.spent = round2(entry.spent)
        entry.spentVariable = round2(entry.spentVariable)
        entry.committedItems.sort((a, b) => a.date.localeCompare(b.date))
        entry.spentItems.sort((a, b) => a.date.localeCompare(b.date))
    }
    return result
}

// Receita prevista do período: recorrentes + pendentes + já recebidas (toda
// receita não cancelada, fora transferências).
export function sumIncome(transactions: any[]): number {
    return round2(transactions.filter(isPlannableIncome).reduce((sum, t) => sum + Number(t.amount), 0))
}

// Andamento da renda do período: o que já entrou, o que ainda vai entrar
// (pendente com data de hoje em diante) e o que está atrasado (pendente com
// data já passada). Base do aviso "a renda real ficou abaixo da prevista".
export interface IncomeProgress {
    received: number
    pendingAhead: number
    pendingLate: number
}

export function incomeProgress(transactions: any[], today: Date): IncomeProgress {
    const startOfToday = startOfDay(today)
    let received = 0
    let pendingAhead = 0
    let pendingLate = 0
    for (const t of transactions) {
        if (!isPlannableIncome(t)) continue
        const amount = Number(t.amount)
        if (t.status === 'PAID') received += amount
        else if (new Date(t.date) < startOfToday) pendingLate += amount
        else pendingAhead += amount
    }
    return { received: round2(received), pendingAhead: round2(pendingAhead), pendingLate: round2(pendingLate) }
}

// Gasto variável (não comprometido) por categoria num período passado inteiro.
export function variableSpendByCategory(transactions: any[]): Map<string, number> {
    const result = new Map<string, number>()
    for (const t of transactions) {
        if (!isPlannableExpense(t) || commitmentKind(t)) continue
        const key = t.categoryId ?? UNCATEGORIZED_KEY
        result.set(key, (result.get(key) ?? 0) + Number(t.amount))
    }
    return result
}

// Média do gasto variável por categoria nos períodos anteriores. Divide pela
// quantidade de períodos em que a conta TEVE movimento (não sempre por 3) —
// quem começou a usar o app mês passado não ganha uma média artificialmente
// baixa (1/3 do gasto real).
export function averageVariableSpend(previousPeriods: any[][]): Map<string, number> {
    const withData = previousPeriods.filter((txs) => txs.some((t) => t.status !== 'CANCELLED'))
    const result = new Map<string, number>()
    if (withData.length === 0) return result
    for (const txs of withData) {
        for (const [key, value] of variableSpendByCategory(txs)) {
            result.set(key, (result.get(key) ?? 0) + value)
        }
    }
    for (const [key, value] of result) result.set(key, round2(value / withData.length))
    return result
}

export interface WishInput {
    id: string
    status: string
    priority: number
    estimatedAmount: number
    actualAmount: number | null
}

export interface WishFit {
    fits: boolean
    missing: number
}

// Percorre os desejos em aberto por prioridade consumindo a margem que sobra
// depois dos já comprados: cabe enquanto o acumulado ≤ disponível; o primeiro
// que não cabe mostra quanto falta pra ele (acumulado − disponível) e os
// seguintes também não cabem (missing = o próprio valor). Comprado sempre "cabe".
export function computeWishFits(wishes: WishInput[], freeMargin: number): { fits: Map<string, WishFit>; wishesPlanned: number } {
    const sorted = [...wishes].sort((a, b) => a.priority - b.priority)
    const bought = sorted.filter((w) => w.status === 'BOUGHT')
    const boughtTotal = bought.reduce((sum, w) => sum + (w.actualAmount ?? w.estimatedAmount), 0)
    const available = freeMargin - boughtTotal

    const fits = new Map<string, WishFit>()
    for (const w of bought) fits.set(w.id, { fits: true, missing: 0 })

    let accumulated = 0
    let blocked = false
    let openPlanned = 0
    for (const w of sorted.filter((x) => x.status === 'OPEN')) {
        if (blocked) {
            fits.set(w.id, { fits: false, missing: round2(w.estimatedAmount) })
            continue
        }
        accumulated += w.estimatedAmount
        if (round2(accumulated) <= round2(available)) {
            fits.set(w.id, { fits: true, missing: 0 })
            openPlanned += w.estimatedAmount
        } else {
            fits.set(w.id, { fits: false, missing: round2(accumulated - available) })
            blocked = true
        }
    }

    return { fits, wishesPlanned: round2(openPlanned + boughtTotal) }
}
