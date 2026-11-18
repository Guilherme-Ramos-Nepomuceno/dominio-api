// Regras compartilhadas de "o que é receita/despesa de verdade" e "o que já
// está comprometido" — usadas pelos agregados do mês (StatsService) e pelo
// plano/semana (PlanService), pra que os números batam entre as telas.

// Lançamento sem categoria (registro sem atrito, ainda na caixa de entrada)
// continua contando nos totais — pelo tipo da própria transação, já que não
// há categoria pra dizer se é receita ou despesa. Com categoria, mantém o
// critério de sempre (o tipo da categoria).
export function effectiveType(t: { type?: string | null; category?: { type?: string | null } | null }): 'INCOME' | 'EXPENSE' {
    return (t.category?.type ?? t.type) as 'INCOME' | 'EXPENSE'
}

const TRANSFER_DESCRIPTIONS = ['Transferência entre contas']

// Transferência entre contas próprias / pagamento de fatura: dinheiro mudando
// de bolso, não receita/despesa real (o gasto de fatura já conta em cada
// compra individual).
export function isExcludedFromTotals(t: { description?: string | null; category?: { excludedFromTotals?: boolean | null } | null }): boolean {
    return TRANSFER_DESCRIPTIONS.some((d) => t.description?.includes(d)) || !!t.category?.excludedFromTotals
}

import { parseCardInstallment } from './card-installments'

export type CommitmentKind = 'RECURRING' | 'INSTALLMENT' | 'PENDING'

// Lado crédito de um cartão: compra que entra na fatura. Num cartão só de
// crédito tudo é crédito; no combinado, só o que foi marcado como CREDIT.
export function isCreditSideExpense(t: {
    paymentMethod?: string | null
    card?: { hasCredit?: boolean | null; hasDebit?: boolean | null } | null
}): boolean {
    if (!t.card?.hasCredit) return false
    if (t.card.hasDebit) return t.paymentMethod === 'CREDIT'
    return true
}

const TRAILING_INSTALLMENT_RE = /(?:^|\s)(\d{1,2})\s*\/\s*(\d{1,2})\s*$/

// Descrição com marca de parcela: "… PARC 01/03 …" (fatura do banco) ou
// "Nome 1/2" no fim (lançado à mão). Não dá pra separar "1/2" de uma data, então
// o pior caso é tratar como parcela algo que termina em data — o que só mantém
// o comportamento de antes (comprometido).
export function hasInstallmentMark(description: string | null | undefined): boolean {
    if (!description) return false
    if (parseCardInstallment(description)) return true
    const match = TRAILING_INSTALLMENT_RE.exec(description.trim())
    if (!match) return false
    const current = Number(match[1])
    const total = Number(match[2])
    return current >= 1 && total >= 2 && current <= total && total <= 48
}

// Comprometido = o que já está "contratado" pro mês independente da vontade
// do dia a dia — mesma base do Fechamento do Mês (parcelas, recorrentes e
// contas a pagar, ver cardlessPending em StatsService.getMonthData). Parcela
// tem precedência sobre recorrência (as duas usam parentId).
//
// Compra no crédito fica PENDENTE até a fatura ser paga, mas isso é só o ciclo
// do cartão, não um compromisso: ela é gasto variável como qualquer outra.
// Só vira comprometida se for parcela (campo `installments` ou marca na
// descrição) ou recorrente. Conta a pagar fora do crédito (boleto, débito
// agendado) continua comprometida enquanto pendente.
export function commitmentKind(t: {
    installments?: number | null
    recurrence?: string | null
    parentId?: string | null
    status?: string | null
    description?: string | null
    paymentMethod?: string | null
    card?: { hasCredit?: boolean | null; hasDebit?: boolean | null } | null
}): CommitmentKind | null {
    if (t.installments && t.installments > 1) return 'INSTALLMENT'
    if ((t.recurrence && t.recurrence !== 'NONE') || t.parentId) return 'RECURRING'
    const creditSide = isCreditSideExpense(t)
    if (creditSide && hasInstallmentMark(t.description)) return 'INSTALLMENT'
    if (t.status === 'PENDING' && !creditSide) return 'PENDING'
    return null
}

// Despesa que entra no plano: tipo efetivo despesa, não cancelada e fora das
// categorias de transferência/pagamento de fatura.
export function isPlannableExpense(t: any): boolean {
    return effectiveType(t) === 'EXPENSE' && t.status !== 'CANCELLED' && !isExcludedFromTotals(t)
}

export function isPlannableIncome(t: any): boolean {
    return effectiveType(t) === 'INCOME' && t.status !== 'CANCELLED' && !isExcludedFromTotals(t)
}

// --- Estorno ---
//
// Dinheiro que volta de uma compra (estorno, cashback, anuidade devolvida).
// Guardado como RECEITA na categoria de sistema "Estorno" (Category.isRefund)
// — assim o saldo da conta fica certo sem regra nenhuma. Nos totais de
// receita/despesa, porém, ele não é receita: é gasto NEGATIVO na categoria da
// compra estornada (`refundCategoryId`), ou no próprio "Estorno" quando não
// se sabe de qual compra veio.
export function isRefund(t: { category?: { isRefund?: boolean | null } | null }): boolean {
    return !!t.category?.isRefund
}

// Visão "pra somar" de um lançamento: estorno vira despesa negativa na
// categoria que ele desconta; o resto passa igual. Aplicar só em quem SOMA
// (agregados do mês, plano, semana) — nunca em lista exibida ao usuário.
export function asSpending<T extends { type?: string | null; amount?: unknown; categoryId?: string | null; category?: any; refundCategoryId?: string | null; refundCategory?: any }>(t: T): T {
    if (!isRefund(t)) return t
    const target = t.refundCategoryId && t.refundCategory ? t.refundCategory : t.category
    return {
        ...t,
        type: 'EXPENSE',
        amount: -Number(t.amount),
        categoryId: target?.id ?? t.categoryId,
        category: { ...target, type: 'EXPENSE', excludedFromTotals: false, isRefund: false },
    }
}
