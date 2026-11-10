import { Invoice, TransactionStatus, TransactionType } from '@prisma/client'

export interface BankAccountSnapshot {
    accountType: string
    bankBalance: number | null
    creditLimit: number | null
    availableCreditLimit: number | null
    minimumPayment: number | null
    balanceDueDate: Date | null
    bankSyncedAt: Date
}

export interface BankInvoiceData {
    cardId: string
    year: number
    month: number
    pluggyBillId: string
    closingDate: Date
    dueDate: Date
    bankTotal: number
    bankPaidAmount: number
    bankMinimumPayment: number | null
    bankPaid: boolean
    bankSyncedAt: Date
}

export interface ReconcilableTransaction {
    id: string
    externalId: string
    cardId: string | null
    amount: number
    type: TransactionType
    status: TransactionStatus
    date: Date
    invoiceId: string | null
}

export interface BankMappingSummary {
    cardId: string
    paymentMethod: 'CREDIT' | 'DEBIT' | null
    accountType: string | null
    bankBalance: number | null
    creditLimit: number | null
    availableCreditLimit: number | null
    minimumPayment: number | null
    balanceDueDate: Date | null
    bankSyncedAt: Date | null
}

export interface IBankSyncRepository {
    updateMappingSnapshot(mappingId: string, data: BankAccountSnapshot): Promise<void>
    markMappingReconciled(mappingId: string, at: Date): Promise<void>
    updateCardFromBank(cardId: string, data: { limit?: number | null; closingDate?: number | null; dueDate?: number | null }): Promise<void>
    upsertBankInvoice(data: BankInvoiceData): Promise<Invoice>
    findInvoiceIdsByBillIds(billIds: string[]): Promise<Map<string, string>>
    findTransactionsByExternalIds(userId: string, externalIds: string[]): Promise<ReconcilableTransaction[]>
    findOldestTransactionDate(userId: string, cardId: string): Promise<Date | null>
    updateTransaction(id: string, data: { invoiceId?: string | null; amount?: number }): Promise<void>
    // Compras PENDENTES em faturas que o banco diz estarem quitadas → PAGAS.
    settlePaidInvoices(userId: string): Promise<number>
    findMappingSummariesByCardIds(cardIds: string[]): Promise<BankMappingSummary[]>
    // Total aguardando revisão (fila da Pluggy) por fatura do banco.
    sumPendingByBillId(billId: string): Promise<number>
    // Registrado numa fatura: despesas − estornos (sem transferência/pagamento
    // de fatura, que são `excludedFromTotals`), sem canceladas.
    sumRegisteredByInvoiceId(invoiceId: string): Promise<number>
    cardHasBankCredit(cardId: string): Promise<boolean>
}
