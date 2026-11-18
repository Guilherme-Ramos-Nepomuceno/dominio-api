import { PluggyClient } from 'pluggy-sdk'
import { ProjectedInstallment } from '../../utils/card-installments'

export interface BankSyncMapping {
    id: string
    pluggyAccountId: string
    cardId: string
    paymentMethod: 'CREDIT' | 'DEBIT' | null
    invoicesReconciledAt: Date | null
}

export interface BankSyncAccountResult {
    accountType: string
    invoicesUpserted: number
    transactionsMoved: number
    amountsFixed: number
}

export interface CardBankDTO {
    // Conta corrente/poupança vinculada: saldo real no banco.
    account: { balance: number; syncedAt: string | null } | null
    // Cartão de crédito vinculado: limite em uso, limite e disponível reais.
    credit: {
        used: number
        limit: number | null
        available: number | null
        minimumPayment: number | null
        dueDate: string | null // AAAA-MM-DD
        syncedAt: string | null
    } | null
}

export interface InvoiceBankSummaryDTO {
    total: number
    paidAmount: number
    minimumPayment: number | null
    paid: boolean
    syncedAt: string | null
    registered: number
    awaitingReview: number
    // banco − registrado − aguardando revisão. Positivo: compras que o app não
    // tem (antes do início da importação, ignoradas). Negativo: registrado a
    // mais que o banco.
    unregistered: number
}

export interface IPluggyBankSyncUseCase {
    syncAccount(userId: string, mapping: BankSyncMapping, client: PluggyClient, now?: Date): Promise<BankSyncAccountResult>
    assignBillInvoices(userId: string, entries: Array<{ externalId: string; pluggyBillId: string | null }>): Promise<void>
    settlePaidInvoices(userId: string): Promise<number>
    getCardBankData(cardIds: string[]): Promise<Map<string, CardBankDTO>>
    // Igual a getCardBankData + quais cartões têm crédito ligado ao banco, numa consulta.
    getCardsBankInfo(cardIds: string[]): Promise<{ byCard: Map<string, CardBankDTO>; bankCreditCardIds: Set<string> }>
    getInvoiceBankSummary(invoice: { id: string; pluggyBillId: string | null; bankTotal: unknown; bankPaidAmount: unknown; bankMinimumPayment: unknown; bankPaid: boolean; bankSyncedAt: Date | null }): Promise<InvoiceBankSummaryDTO | null>
    cardHasBankCredit(cardId: string): Promise<boolean>
    getOpenInvoice(cardId: string, bankLinked: boolean, now?: Date): Promise<OpenInvoiceDTO | null>
    // Parcelas de compras antigas que o banco ainda não mandou e que caem
    // nessa fatura (só cartão ligado ao banco; vazio nos outros).
    getProjectedInstallments(cardId: string, year: number, month: number, now?: Date): Promise<ProjectedInstallment[]>
}

// Fatura aberta do cartão (a que recebe as compras de hoje) e quanto ela soma
// até agora — é o que a pessoa vai pagar no próximo vencimento.
export interface OpenInvoiceDTO {
    year: number
    month: number
    closingDate: string // AAAA-MM-DD
    dueDate: string // AAAA-MM-DD
    total: number
    registered: number
    awaitingReview: number
    // Cartão ligado ao banco: lançamentos manuais nessa fatura, fora do total.
    manualExcluded: number
    // Parcelas previstas (o banco ainda não mandou) — já somadas no total.
    projected: number
}
