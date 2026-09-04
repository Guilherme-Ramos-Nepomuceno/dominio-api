import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CategoryRepository } from '../category.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        category: {
            create: vi.fn(),
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        transaction: {
            count: vi.fn(),
        }
    }
}))

describe('CategoryRepository', () => {
    let sut: CategoryRepository

    beforeEach(() => {
        sut = new CategoryRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.category.create with correct data', async () => {
            const data = { name: 'Food', color: 'red', type: 'EXPENSE' as const, userId: 'user-id' }
            const mockCategory = { id: 'cat-1', ...data }

            vi.mocked(prisma.category.create).mockResolvedValueOnce(mockCategory as any)

            const result = await sut.create(data)

            expect(prisma.category.create).toHaveBeenCalledWith({ data })
            expect(result).toEqual(mockCategory)
        })
    })

    describe('findAll', () => {
        it('should call prisma.category.findMany with correct parameters', async () => {
            const mockCategories = [{ id: 'cat-1' }]

            vi.mocked(prisma.category.findMany).mockResolvedValueOnce(mockCategories as any)

            const result = await sut.findAll('user-id')

            expect(prisma.category.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                orderBy: { name: 'asc' },
            })
            expect(result).toEqual(mockCategories)
        })
    })

    describe('findAllByUserIds', () => {
        it('should call prisma.category.findMany scoped to the given user ids', async () => {
            const mockCategories = [{ id: 'cat-1' }]

            vi.mocked(prisma.category.findMany).mockResolvedValueOnce(mockCategories as any)

            const result = await sut.findAllByUserIds(['couple-id', 'partner-a', 'partner-b'])

            expect(prisma.category.findMany).toHaveBeenCalledWith({
                where: { userId: { in: ['couple-id', 'partner-a', 'partner-b'] } },
                orderBy: { name: 'asc' },
            })
            expect(result).toEqual(mockCategories)
        })
    })

    describe('findById', () => {
        it('should call prisma.category.findUnique with correct id', async () => {
            const mockCategory = { id: 'cat-1' }

            vi.mocked(prisma.category.findUnique).mockResolvedValueOnce(mockCategory as any)

            const result = await sut.findById('cat-1')

            expect(prisma.category.findUnique).toHaveBeenCalledWith({ where: { id: 'cat-1' } })
            expect(result).toEqual(mockCategory)
        })
    })

    describe('update', () => {
        it('should call prisma.category.update with correct data', async () => {
            const data = { name: 'Updated Category' }
            const mockCategory = { id: 'cat-1', name: 'Updated Category' }

            vi.mocked(prisma.category.update).mockResolvedValueOnce(mockCategory as any)

            const result = await sut.update('cat-1', data)

            expect(prisma.category.update).toHaveBeenCalledWith({ where: { id: 'cat-1' }, data })
            expect(result).toEqual(mockCategory)
        })
    })

    describe('delete', () => {
        it('should call prisma.category.delete with correct id', async () => {
            const mockCategory = { id: 'cat-1' }

            vi.mocked(prisma.category.delete).mockResolvedValueOnce(mockCategory as any)

            const result = await sut.delete('cat-1')

            expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: 'cat-1' } })
            expect(result).toEqual(mockCategory)
        })
    })

    describe('hasTransactions', () => {
        it('should return true if category has transactions', async () => {
            vi.mocked(prisma.transaction.count).mockResolvedValueOnce(5)

            const result = await sut.hasTransactions('cat-1')

            expect(prisma.transaction.count).toHaveBeenCalledWith({ where: { categoryId: 'cat-1' } })
            expect(result).toBe(true)
        })

        it('should return false if category has no transactions', async () => {
            vi.mocked(prisma.transaction.count).mockResolvedValueOnce(0)

            const result = await sut.hasTransactions('cat-1')

            expect(prisma.transaction.count).toHaveBeenCalledWith({ where: { categoryId: 'cat-1' } })
            expect(result).toBe(false)
        })
    })
})
