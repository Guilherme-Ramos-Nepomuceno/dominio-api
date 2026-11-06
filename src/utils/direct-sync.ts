// Sincronização direta (Setting.pluggyDirectSync): o que chega da Pluggy entra
// sem passar pela revisão — com categoria quando já veio sugerida, senão cai
// em "A classificar". Só fica na revisão o que depende de uma decisão da
// pessoa e, se entrasse sozinho, duplicaria ou contaria dinheiro em dobro.

export interface DirectSyncRow {
    id: string
    type: 'INCOME' | 'EXPENSE'
    amount: number
    date: Date
    cardId: string
    matchedInvoiceCardId: string | null
    invoicePaymentDecision: string | null
    matchedManualTransactionId: string | null
    duplicateDecision: string | null
    matchedTransferCardId: string | null
}

// Mesma janela do pareamento de transferências entre contas.
export const TRANSFER_PAIR_MAX_DIFF_MS = 3 * 24 * 60 * 60 * 1000

export function directSyncConfirmableIds(rows: DirectSyncRow[]): string[] {
    return rows.filter((row) => !needsReview(row, rows)).map((row) => row.id)
}

function needsReview(row: DirectSyncRow, rows: DirectSyncRow[]): boolean {
    // "É pagamento da fatura?" sem resposta: confirmar sozinho criaria a saída
    // na conta e deixaria a fatura em aberto (ou o contrário).
    if (row.matchedInvoiceCardId && !row.invoicePaymentDecision) return true
    // "Já lancei isso na mão?" sem resposta: confirmar criaria um lançamento
    // duplicado.
    if (row.matchedManualTransactionId && !row.duplicateDecision) return true
    // Transferência para uma conta reconhecida: se a outra ponta também veio
    // da Pluggy, as duas entram juntas. Se não veio, a revisão cria a ponta
    // espelhada no outro cartão — entrando direto, o saldo de lá ficaria errado.
    if (row.matchedTransferCardId && !hasCounterpart(row, rows)) return true
    return false
}

function hasCounterpart(row: DirectSyncRow, rows: DirectSyncRow[]): boolean {
    return rows.some(
        (other) =>
            other.id !== row.id &&
            other.cardId === row.matchedTransferCardId &&
            other.type !== row.type &&
            other.amount === row.amount &&
            Math.abs(other.date.getTime() - row.date.getTime()) <= TRANSFER_PAIR_MAX_DIFF_MS,
    )
}
