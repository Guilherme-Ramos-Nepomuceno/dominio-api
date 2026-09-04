import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ITransactionRepository, TransactionFilters } from '../types/protocols/transaction-repository.protocol'

@injectable()
export class TransactionRepository implements ITransactionRepository {
    async create(data: Prisma.TransactionUncheckedCreateInput) {
        return prisma.transaction.create({
            data,
            include: { category: true, card: true },
        })
    }

    private applyCommonFilters(where: Prisma.TransactionWhereInput, filters: Omit<TransactionFilters, 'userId'>): void {
        if (filters.month) {
            const [year, month] = filters.month.split('-').map(Number)
            const startDate = new Date(year, month - 1, 1)
            const endDate = new Date(year, month, 0, 23, 59, 59, 999)
            where.date = { gte: startDate, lte: endDate }
        }

        if (filters.type) where.type = filters.type
        if (filters.status) where.status = filters.status
        if (filters.cardId) where.cardId = filters.cardId
        if (filters.categoryId) where.categoryId = filters.categoryId
    }

    async findAll(filters: TransactionFilters) {
        const where: Prisma.TransactionWhereInput = { userId: filters.userId }
        this.applyCommonFilters(where, filters)

        return prisma.transaction.findMany({
            where,
            include: { category: true, card: true, children: true },
            orderBy: { date: 'desc' },
        })
    }

    // Conta do casal: mostra as transações lançadas diretamente nela, mais as
    // transações marcadas como "isCasal" nas contas pessoais dos dois parceiros —
    // já que o casal pode não ter cartão/conta conjunta para tudo.
    async findAllForCouple(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>) {
        const where: Prisma.TransactionWhereInput = {
            OR: [
                { userId: coupleUserId },
                { userId: { in: personalUserIds }, isCasal: true },
            ],
        }
        this.applyCommonFilters(where, filters)

        return prisma.transaction.findMany({
            where,
            include: { category: true, card: true, children: true },
            orderBy: { date: 'desc' },
        })
    }

    async findById(id: string) {
        return prisma.transaction.findUnique({
            where: { id },
            include: { category: true, card: true, children: true },
        })
    }

    async findByParentId(parentId: string) {
        return prisma.transaction.findMany({
            where: { parentId },
            include: { category: true, card: true },
            orderBy: { date: 'asc' },
        })
    }

    async findPendingByUserId(userId: string) {
        return prisma.transaction.findMany({
            where: { userId, status: 'PENDING' },
            include: { category: true, card: true },
            orderBy: { date: 'asc' },
        })
    }

    async findByCardAndMonth(cardId: string, userId: string) {
        return prisma.transaction.findMany({
            where: { cardId, userId },
            include: { category: true, card: true },
            orderBy: { date: 'asc' },
        })
    }

    async update(id: string, data: Prisma.TransactionUncheckedUpdateInput) {
        return prisma.transaction.update({
            where: { id },
            data,
            include: { category: true, card: true },
        })
    }

    async updateMany(ids: string[], data: Prisma.TransactionUncheckedUpdateInput) {
        return prisma.transaction.updateMany({
            where: { id: { in: ids } },
            data,
        })
    }

    async reassignCard(userId: string, fromCardId: string, toCardId: string) {
        return prisma.transaction.updateMany({
            where: { userId, cardId: fromCardId },
            data: { cardId: toCardId },
        })
    }

    async cancelSeriesFrom(userId: string, headId: string, fromDate: Date) {
        return prisma.transaction.updateMany({
            where: {
                userId,
                OR: [{ id: headId }, { parentId: headId }],
                date: { gte: fromDate },
                status: { not: 'CANCELLED' },
            },
            data: { status: 'CANCELLED' },
        })
    }

    async delete(id: string) {
        return prisma.transaction.delete({ where: { id } })
    }

    async deleteAllByUserId(userId: string) {
        return prisma.transaction.deleteMany({ where: { userId } })
    }

    async countByCategory(categoryId: string): Promise<number> {
        return prisma.transaction.count({ where: { categoryId } })
    }
}
