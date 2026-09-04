import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TransactionRepository } from '../transaction.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        transaction: {
            create: vi.fn(),
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
            delete: vi.fn(),
            deleteMany: vi.fn(),
            count: vi.fn(),
        }
    }
}))

describe('TransactionRepository', () => {
    let sut: TransactionRepository

    beforeEach(() => {
        sut = new TransactionRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.transaction.create with include', async () => {
            const data = { amount: 100, userId: 'user-id', type: 'EXPENSE' as const, description: 'Desc', date: new Date(), categoryId: 'cat-1' }
            const mockTx = { id: 'tx-1', ...data }

            vi.mocked(prisma.transaction.create).mockResolvedValueOnce(mockTx as any)

            const result = await sut.create(data)

            expect(prisma.transaction.create).toHaveBeenCalledWith({
                data,
                include: { category: true, card: true },
            })
            expect(result).toEqual(mockTx)
        })
    })

    describe('findAll', () => {
        it('should build where clause correctly with basic filters', async () => {
            const mockTxs = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTxs as any)

            const filters = { userId: 'user-id', type: 'INCOME' as const, status: 'PAID' as const, cardId: 'card-1', categoryId: 'cat-1' }
            const result = await sut.findAll(filters)

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: {
                    userId: 'user-id',
                    type: 'INCOME',
                    status: 'PAID',
                    cardId: 'card-1',
                    categoryId: 'cat-1'
                },
                include: { category: true, card: true, children: true },
                orderBy: { date: 'desc' },
            })
            expect(result).toEqual(mockTxs)
        })

        it('should build where clause with date range if month is provided', async () => {
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce([] as any)

            await sut.findAll({ userId: 'user-id', month: '2026-03' })

            expect(prisma.transaction.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({
                    userId: 'user-id',
                    date: {
                        gte: new Date(2026, 2, 1),
                        lte: new Date(2026, 3, 0, 23, 59, 59, 999)
                    }
                })
            }))
        })
    })

    describe('findAllForCouple', () => {
        it('should build an OR where clause combining the couple account and isCasal-tagged partner transactions', async () => {
            const mockTxs = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTxs as any)

            const result = await sut.findAllForCouple('couple-id', ['partner-a', 'partner-b'], { type: 'EXPENSE' as const })

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: {
                    OR: [
                        { userId: 'couple-id' },
                        { userId: { in: ['partner-a', 'partner-b'] }, isCasal: true },
                    ],
                    type: 'EXPENSE',
                },
                include: { category: true, card: true, children: true },
                orderBy: { date: 'desc' },
            })
            expect(result).toEqual(mockTxs)
        })
    })

    describe('findById', () => {
        it('should call prisma.transaction.findUnique', async () => {
            const mockTx = { id: 'tx-1' }
            vi.mocked(prisma.transaction.findUnique).mockResolvedValueOnce(mockTx as any)

            const result = await sut.findById('tx-1')

            expect(prisma.transaction.findUnique).toHaveBeenCalledWith({
                where: { id: 'tx-1' },
                include: { category: true, card: true, children: true },
            })
            expect(result).toEqual(mockTx)
        })
    })

    describe('findByParentId', () => {
        it('should call prisma.transaction.findMany with parentId', async () => {
            const mockTxs = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTxs as any)

            const result = await sut.findByParentId('parent-1')

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: { parentId: 'parent-1' },
                include: { category: true, card: true },
                orderBy: { date: 'asc' },
            })
            expect(result).toEqual(mockTxs)
        })
    })

    describe('findPendingByUserId', () => {
        it('should call prisma.transaction.findMany for pending transactions', async () => {
            const mockTxs = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTxs as any)

            const result = await sut.findPendingByUserId('user-id')

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id', status: 'PENDING' },
                include: { category: true, card: true },
                orderBy: { date: 'asc' },
            })
            expect(result).toEqual(mockTxs)
        })
    })

    describe('findByCardAndMonth', () => {
        it('should call prisma.transaction.findMany for specific card and user', async () => {
            const mockTxs = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTxs as any)

            const result = await sut.findByCardAndMonth('card-1', 'user-id')

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: { cardId: 'card-1', userId: 'user-id' },
                include: { category: true, card: true },
                orderBy: { date: 'asc' },
            })
            expect(result).toEqual(mockTxs)
        })
    })

    describe('update', () => {
        it('should call prisma.transaction.update', async () => {
            const data = { amount: 200 }
            const mockTx = { id: 'tx-1', amount: 200 }
            vi.mocked(prisma.transaction.update).mockResolvedValueOnce(mockTx as any)

            const result = await sut.update('tx-1', data)

            expect(prisma.transaction.update).toHaveBeenCalledWith({
                where: { id: 'tx-1' },
                data,
                include: { category: true, card: true },
            })
            expect(result).toEqual(mockTx)
        })
    })

    describe('updateMany', () => {
        it('should call prisma.transaction.updateMany', async () => {
            const ids = ['tx-1', 'tx-2']
            const data = { status: 'PAID' as const }
            vi.mocked(prisma.transaction.updateMany).mockResolvedValueOnce({ count: 2 } as any)

            const result = await sut.updateMany(ids, data)

            expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
                where: { id: { in: ids } },
                data,
            })
            expect(result.count).toBe(2)
        })
    })

    describe('cancelSeriesFrom', () => {
        it('should cancel the head and its children from the given date onward', async () => {
            const fromDate = new Date('2026-06-01')
            vi.mocked(prisma.transaction.updateMany).mockResolvedValueOnce({ count: 4 } as any)

            const result = await sut.cancelSeriesFrom('user-id', 'head-1', fromDate)

            expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
                where: {
                    userId: 'user-id',
                    OR: [{ id: 'head-1' }, { parentId: 'head-1' }],
                    date: { gte: fromDate },
                    status: { not: 'CANCELLED' },
                },
                data: { status: 'CANCELLED' },
            })
            expect(result.count).toBe(4)
        })
    })

    describe('reassignCard', () => {
        it('should move every transaction from one card to another', async () => {
            vi.mocked(prisma.transaction.updateMany).mockResolvedValueOnce({ count: 3 } as any)

            const result = await sut.reassignCard('user-id', 'card-old', 'card-new')

            expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
                where: { userId: 'user-id', cardId: 'card-old' },
                data: { cardId: 'card-new' },
            })
            expect(result.count).toBe(3)
        })
    })

    describe('delete', () => {
        it('should call prisma.transaction.delete', async () => {
            const mockTx = { id: 'tx-1' }
            vi.mocked(prisma.transaction.delete).mockResolvedValueOnce(mockTx as any)

            const result = await sut.delete('tx-1')

            expect(prisma.transaction.delete).toHaveBeenCalledWith({ where: { id: 'tx-1' } })
            expect(result).toEqual(mockTx)
        })
    })

    describe('deleteAllByUserId', () => {
        it('should call prisma.transaction.deleteMany scoped to the user', async () => {
            vi.mocked(prisma.transaction.deleteMany).mockResolvedValueOnce({ count: 3 })

            const result = await sut.deleteAllByUserId('user-id')

            expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-id' } })
            expect(result).toEqual({ count: 3 })
        })
    })

    describe('countByCategory', () => {
        it('should call prisma.transaction.count', async () => {
            vi.mocked(prisma.transaction.count).mockResolvedValueOnce(5)

            const result = await sut.countByCategory('cat-1')

            expect(prisma.transaction.count).toHaveBeenCalledWith({ where: { categoryId: 'cat-1' } })
            expect(result).toBe(5)
        })
    })
})
