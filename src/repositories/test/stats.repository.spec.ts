import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StatsRepository } from '../stats.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        transaction: {
            findMany: vi.fn(),
            aggregate: vi.fn(),
        },
        card: {
            findMany: vi.fn(),
        },
        savingsGoal: {
            aggregate: vi.fn(),
        }
    }
}))

describe('StatsRepository', () => {
    let sut: StatsRepository

    beforeEach(() => {
        sut = new StatsRepository()
        vi.clearAllMocks()
    })

    describe('getTransactionsInPeriod', () => {
        it('should call prisma.transaction.findMany with date range', async () => {
            const mockTransactions = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTransactions as any)

            const year = 2026
            const month = 3
            const startDate = new Date(year, month - 1, 1)
            const endDate = new Date(year, month, 0, 23, 59, 59, 999)

            const result = await sut.getTransactionsInPeriod('user-id', startDate, endDate)

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: {
                    userId: 'user-id',
                    date: { gte: startDate, lte: endDate },
                },
                include: { category: true, card: true, refundCategory: true },
                orderBy: { date: 'desc' },
            })
            expect(result).toEqual(mockTransactions)
        })
    })

    describe('getAllTransactionsByCard', () => {
        it('should call prisma.transaction.findMany filtered by cardId', async () => {
            const mockTransactions = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTransactions as any)

            const result = await sut.getAllTransactionsByCard('user-id', 'card-1')

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id', cardId: 'card-1' },
                include: { category: true },
                orderBy: { date: 'asc' },
            })
            expect(result).toEqual(mockTransactions)
        })
    })

    describe('getCardsByUserId', () => {
        it('should call prisma.card.findMany with correct userId', async () => {
            const mockCards = [{ id: 'card-1' }]
            vi.mocked(prisma.card.findMany).mockResolvedValueOnce(mockCards as any)

            const result = await sut.getCardsByUserId('user-id')

            expect(prisma.card.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                include: { savings: true },
            })
            expect(result).toEqual(mockCards)
        })
    })

    describe('getSavingsTotals', () => {
        it('should aggregate currentAmount for user savings', async () => {
            vi.mocked(prisma.savingsGoal.aggregate).mockResolvedValueOnce({
                _sum: { currentAmount: 1500 }
            } as any)

            const result = await sut.getSavingsTotals('user-id')

            expect(prisma.savingsGoal.aggregate).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                _sum: { currentAmount: true },
            })
            expect(result).toBe(1500)
        })

        it('should return 0 if null', async () => {
            vi.mocked(prisma.savingsGoal.aggregate).mockResolvedValueOnce({
                _sum: { currentAmount: null }
            } as any)

            const result = await sut.getSavingsTotals('user-id')
            expect(result).toBe(0)
        })
    })

    describe('getAccountBalance', () => {
        it('should return difference between income and expense', async () => {
            vi.mocked(prisma.transaction.aggregate)
                .mockResolvedValueOnce({ _sum: { amount: 5000 } } as any) // INCOME
                .mockResolvedValueOnce({ _sum: { amount: 2000 } } as any) // EXPENSE

            const result = await sut.getAccountBalance('user-id', 'card-1')

            expect(prisma.transaction.aggregate).toHaveBeenCalledTimes(2)
            expect(prisma.transaction.aggregate).toHaveBeenNthCalledWith(1, {
                where: {
                    userId: 'user-id',
                    cardId: 'card-1',
                    status: 'PAID',
                    OR: [{ category: { type: 'INCOME' } }, { categoryId: null, type: 'INCOME' }],
                },
                _sum: { amount: true },
            })
            expect(result).toBe(3000)
        })

        it('should return difference with 0 if null aggregates', async () => {
            vi.mocked(prisma.transaction.aggregate)
                .mockResolvedValueOnce({ _sum: { amount: null } } as any) // INCOME
                .mockResolvedValueOnce({ _sum: { amount: null } } as any) // EXPENSE

            const result = await sut.getAccountBalance('user-id', 'card-1')
            expect(result).toBe(0)
        })
    })
})
