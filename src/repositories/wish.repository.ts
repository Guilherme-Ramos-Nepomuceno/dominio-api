import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma, WishStatus } from '@prisma/client'
import { IWishRepository } from '../types/protocols/wish-repository.protocol'

@injectable()
export class WishRepository implements IWishRepository {
    async findByPeriod(userId: string, year: number, month: number, statuses?: WishStatus[]) {
        return prisma.wish.findMany({
            where: { userId, year, month, ...(statuses && { status: { in: statuses } }) },
            orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        })
    }

    async findById(id: string) {
        return prisma.wish.findUnique({ where: { id } })
    }

    async create(data: Prisma.WishUncheckedCreateInput) {
        return prisma.wish.create({ data })
    }

    async update(id: string, data: Prisma.WishUncheckedUpdateInput) {
        return prisma.wish.update({ where: { id }, data })
    }

    async maxPriority(userId: string, year: number, month: number): Promise<number> {
        const result = await prisma.wish.aggregate({ where: { userId, year, month }, _max: { priority: true } })
        return result._max.priority ?? -1
    }

    async reorder(userId: string, ids: string[]) {
        await prisma.$transaction(
            ids.map((id, index) => prisma.wish.updateMany({ where: { id, userId }, data: { priority: index } })),
        )
    }

    async findLinkedTransactionIds(transactionIds: string[]): Promise<string[]> {
        if (transactionIds.length === 0) return []
        const rows = await prisma.wish.findMany({
            where: { transactionId: { in: transactionIds } },
            select: { transactionId: true },
        })
        return rows.map((r) => r.transactionId).filter((id): id is string => !!id)
    }

    async countBoughtInYear(userId: string, year: number): Promise<number> {
        return prisma.wish.count({ where: { userId, year, status: 'BOUGHT' } })
    }
}
