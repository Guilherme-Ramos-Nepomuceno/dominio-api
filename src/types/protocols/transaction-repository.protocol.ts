import { Prisma, Transaction, TransactionStatus, Category, Card } from '@prisma/client'

export interface TransactionFilters {
    userId: string
    month?: string // YYYY-MM
    type?: 'INCOME' | 'EXPENSE'
    status?: TransactionStatus
    cardId?: string
    categoryId?: string
}

export type TransactionWithDetails = Transaction & {
    category: Category | null,
    card: Card | null,
    children?: Transaction[]
}

export interface ITransactionRepository {
    create(data: Prisma.TransactionUncheckedCreateInput): Promise<TransactionWithDetails>
    findAll(filters: TransactionFilters): Promise<TransactionWithDetails[]>
    findAllForCouple(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>): Promise<TransactionWithDetails[]>
    findById(id: string): Promise<TransactionWithDetails | null>
    findByParentId(parentId: string): Promise<TransactionWithDetails[]>
    findPendingByUserId(userId: string): Promise<TransactionWithDetails[]>
    findByCardAndMonth(cardId: string, userId: string): Promise<TransactionWithDetails[]>
    update(id: string, data: Prisma.TransactionUncheckedUpdateInput): Promise<TransactionWithDetails>
    updateMany(ids: string[], data: Prisma.TransactionUncheckedUpdateInput): Promise<Prisma.BatchPayload>
    cancelSeriesFrom(userId: string, headId: string, fromDate: Date): Promise<Prisma.BatchPayload>
    reassignCard(userId: string, fromCardId: string, toCardId: string): Promise<Prisma.BatchPayload>
    delete(id: string): Promise<Transaction>
    deleteAllByUserId(userId: string): Promise<Prisma.BatchPayload>
    countByCategory(categoryId: string): Promise<number>
}
