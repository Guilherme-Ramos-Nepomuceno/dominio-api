import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { IStatsRepository } from '../types/protocols/stats-repository.protocol'

@injectable()
export class StatsRepository implements IStatsRepository {
    // Período do "mês" financeiro já resolvido (ver src/utils/plan-period.ts).
    async getTransactionsInPeriod(userId: string, startDate: Date, endDate: Date) {
        return prisma.transaction.findMany({
            where: {
                userId,
                date: { gte: startDate, lte: endDate },
            },
            include: { category: true, card: true, refundCategory: true },
            orderBy: { date: 'desc' },
        })
    }

    async getTransactionsInPeriodForCouple(coupleUserId: string, personalUserIds: string[], startDate: Date, endDate: Date) {
        return prisma.transaction.findMany({
            where: {
                date: { gte: startDate, lte: endDate },
                OR: [
                    { userId: coupleUserId },
                    { userId: { in: personalUserIds }, isCasal: true },
                ],
            },
            include: { category: true, card: true, refundCategory: true },
            orderBy: { date: 'desc' },
        })
    }

    async getAllTransactionsByCard(userId: string, cardId: string) {
        return prisma.transaction.findMany({
            where: { userId, cardId },
            include: { category: true },
            orderBy: { date: 'asc' },
        })
    }

    async getCardsByUserId(userId: string) {
        return prisma.card.findMany({
            where: { userId },
            include: { savings: true },
        })
    }

    async getSavingsTotals(userId: string): Promise<number> {
        const result = await prisma.savingsGoal.aggregate({
            where: { userId },
            _sum: { currentAmount: true },
        })
        return Number(result._sum.currentAmount || 0)
    }

    async getSavingsTotalsForCouple(coupleUserId: string, personalUserIds: string[]): Promise<number> {
        const result = await prisma.savingsGoal.aggregate({
            where: {
                OR: [
                    { userId: coupleUserId },
                    { userId: { in: personalUserIds }, isCasal: true },
                ],
            },
            _sum: { currentAmount: true },
        })
        return Number(result._sum.currentAmount || 0)
    }

    async getAccountBalance(userId: string, cardId: string): Promise<number> {
        const incomeResult = await prisma.transaction.aggregate({
            where: {
                userId,
                cardId,
                status: 'PAID',
                // Sem categoria conta pelo tipo da própria transação.
                OR: [{ category: { type: 'INCOME' } }, { categoryId: null, type: 'INCOME' }],
            },
            _sum: { amount: true },
        })

        const expenseResult = await prisma.transaction.aggregate({
            where: {
                userId,
                cardId,
                status: 'PAID',
                OR: [{ category: { type: 'EXPENSE' } }, { categoryId: null, type: 'EXPENSE' }],
            },
            _sum: { amount: true },
        })

        const income = Number(incomeResult._sum.amount || 0)
        const expense = Number(expenseResult._sum.amount || 0)

        return income - expense
    }

    async getTransactionCreatedAtSince(userId: string, personalUserIds: string[] | null, since: Date): Promise<Date[]> {
        const rows = await prisma.transaction.findMany({
            where: {
                createdAt: { gte: since },
                status: { not: 'CANCELLED' },
                OR: personalUserIds
                    ? [{ userId }, { userId: { in: personalUserIds }, isCasal: true }]
                    : [{ userId }],
            },
            select: { createdAt: true },
        })
        return rows.map((r) => r.createdAt)
    }

    // Mesmo filtro de TransactionRepository.countUncategorized (caixa de entrada).
    async countUncategorized(userId: string): Promise<number> {
        return prisma.transaction.count({ where: { userId, categoryId: null, status: { not: 'CANCELLED' }, type: { in: ['EXPENSE', 'INCOME'] } } })
    }

    async countCategorizedSince(userId: string, since: Date): Promise<number> {
        return prisma.transaction.count({ where: { userId, categoryId: { not: null }, categorizedAt: { gte: since } } })
    }
}
