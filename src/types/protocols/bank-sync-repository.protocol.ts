import { Invoice, TransactionStatus, TransactionType } from '@prisma/client'
import { BankCardRow, BankMatchRow, ManualCardRow } from '../../utils/card-installments'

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
    // de fatura, que são `excludedFromTotals`), sem canceladas. Só o que veio
    // do banco (com externalId): em cartão ligado ao banco, lançamento manual
    // não entra na conta da fatura (evita somar duas vezes a mesma compra).
    sumRegisteredByInvoiceId(invoiceId: string): Promise<number>
    // Despesas lançadas à mão (sem externalId) numa fatura — mostradas como
    // "fora do total" em cartão ligado ao banco.
    sumManualByInvoiceId(invoiceId: string): Promise<number>
    // Fatura aberta (o banco ainda não mandou como fatura): o que está na
    // fila de revisão desse cartão desde o início do ciclo.
    sumPendingForOpenCycle(cardId: string, billId: string | null, cycleStart: Date): Promise<number>
    cardHasBankCredit(cardId: string): Promise<boolean>
    // Compras do banco no cartão (com a fatura em que caíram) desde `since` —
    // base da previsão de parcelas.
    findBankCardRows(cardId: string, since: Date): Promise<BankCardRow[]>
    // Despesas lançadas à mão no cartão, em faturas a partir de `since`.
    findManualCardRows(cardId: string, since: Date): Promise<ManualCardRow[]>
    findBankRowsByInvoiceIds(cardId: string, invoiceIds: string[]): Promise<BankMatchRow[]>
    findMergeCandidate(id: string): Promise<MergeCandidate | null>
    // Série lançada à mão (raiz + parcelas filhas), sem as canceladas.
    findManualSeriesIds(userId: string, rootId: string): Promise<string[]>
    // Compras do banco no cartão com valor entre min e max (pra achar a série inteira).
    findBankRowsByAmount(cardId: string, min: number, max: number): Promise<BankMatchRow[]>
    // Junta: as compras do banco ficam com o nome/categoria da pessoa e os
    // lançamentos à mão somem (numa transação só).
    mergeManualIntoBank(manualIds: string[], bankIds: string[], data: { description: string; categoryId: string | null }): Promise<void>
    addDismissedMatch(transactionIds: string[], key: string): Promise<void>
}

export interface MergeCandidate {
    id: string
    userId: string
    cardId: string | null
    externalId: string | null
    type: TransactionType
    status: TransactionStatus
    description: string
    originalDescription: string | null
    amount: number
    categoryId: string | null
    installments: number | null
    parentId: string | null
}
