import { TransactionStatus } from '@prisma/client'
import { TransactionWithDetails } from '../protocols/transaction-repository.protocol'

export interface CreateTransactionDTO {
    description: string
    amount: number
    type: 'INCOME' | 'EXPENSE'
    status?: TransactionStatus
    date: Date
    recurrence?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'NONE'
    parentId?: string
    installments?: number
    currentInstallment?: number
    categoryId: string
    cardId?: string
    paymentMethod?: 'CREDIT' | 'DEBIT'
    isCasal?: boolean
}

export interface TransactionFiltersDTO {
    month?: string
    type?: 'INCOME' | 'EXPENSE'
    status?: TransactionStatus
    cardId?: string
    categoryId?: string
}

export interface TransferToFamilyMemberDTO {
    fromCardId: string
    toMemberId: string
    toCardId: string
    amount: number
    description?: string
}

export interface ITransactionUseCase {
    create(userId: string, data: CreateTransactionDTO): Promise<TransactionWithDetails>
    findAll(userId: string, filters: TransactionFiltersDTO): Promise<TransactionWithDetails[]>
    findById(userId: string, id: string): Promise<TransactionWithDetails>
    update(userId: string, id: string, data: Partial<CreateTransactionDTO>): Promise<TransactionWithDetails>
    delete(userId: string, id: string): Promise<any>
    deleteAll(userId: string): Promise<{ deletedCount: number }>
    markAsPaid(userId: string, transactionId: string, cardId?: string, confirmDate?: string): Promise<TransactionWithDetails>
    cancel(userId: string, transactionId: string): Promise<TransactionWithDetails>
    cancelRecurrence(userId: string, transactionId: string): Promise<{ cancelledCount: number }>
    payFullInvoice(userId: string, cardId: string, month: string): Promise<{ paidCount: number }>
    payPartialInvoice(userId: string, cardId: string, month: string, amount: number): Promise<{ paidCount: number }>
    getPendingVisible(userId: string, creditCardIds: string[]): Promise<TransactionWithDetails[]>
    transfer(userId: string, fromCardId: string, toCardId: string, amount: number, description?: string): Promise<{ success: boolean }>
    transferToFamilyMember(userId: string, dto: TransferToFamilyMemberDTO): Promise<{ success: boolean }>
}
