import { Invoice } from '@prisma/client'
import { TransactionWithDetails } from '../protocols/transaction-repository.protocol'

export interface UpdateInvoiceDTO {
    closingDate?: string // ISO date
    dueDate?: string // ISO date
}

export interface IInvoiceUseCase {
    getOrCreateInvoice(userId: string, cardId: string, year: number, month: number): Promise<Invoice>
    resolveInvoiceIdForDate(cardId: string, date: Date): Promise<string | undefined>
    updateInvoice(userId: string, cardId: string, year: number, month: number, data: UpdateInvoiceDTO): Promise<Invoice>
    moveTransactionInvoice(userId: string, transactionId: string, direction: 'next' | 'previous'): Promise<TransactionWithDetails>
}
