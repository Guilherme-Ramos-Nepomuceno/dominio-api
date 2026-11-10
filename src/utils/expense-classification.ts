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

export type CommitmentKind = 'RECURRING' | 'INSTALLMENT' | 'PENDING'

// Comprometido = o que já está "contratado" pro mês independente da vontade
// do dia a dia — mesma base do Fechamento do Mês (parcelas, recorrentes e
// contas a pagar, ver cardlessPending em StatsService.getMonthData). Parcela
// tem precedência sobre recorrência (as duas usam parentId).
export function commitmentKind(t: {
    installments?: number | null
    recurrence?: string | null
    parentId?: string | null
    status?: string | null
}): CommitmentKind | null {
    if (t.installments && t.installments > 1) return 'INSTALLMENT'
    if ((t.recurrence && t.recurrence !== 'NONE') || t.parentId) return 'RECURRING'
    if (t.status === 'PENDING') return 'PENDING'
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
