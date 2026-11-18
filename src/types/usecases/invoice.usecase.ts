import { Invoice } from '@prisma/client'
import { TransactionWithDetails } from '../protocols/transaction-repository.protocol'
import { InvoiceBankSummaryDTO } from './pluggy-bank-sync.usecase'
import { ProjectedInstallment } from '../../utils/card-installments'

export interface UpdateInvoiceDTO {
    closingDate?: string // ISO date
    dueDate?: string // ISO date
}

export interface IInvoiceUseCase {
    getOrCreateInvoice(userId: string, cardId: string, year: number, month: number): Promise<Invoice>
    getInvoiceWithBank(userId: string, cardId: string, year: number, month: number): Promise<Invoice & { bank: InvoiceBankSummaryDTO | null; projectedInstallments: ProjectedInstallment[] }>
    resolveInvoiceIdForDate(cardId: string, date: Date): Promise<string | undefined>
    resolveInvoiceForDate(cardId: string, date: Date): Promise<Invoice | undefined>
    updateInvoice(userId: string, cardId: string, year: number, month: number, data: UpdateInvoiceDTO): Promise<Invoice>
    moveTransactionInvoice(userId: string, transactionId: string, direction: 'next' | 'previous'): Promise<TransactionWithDetails>
}
