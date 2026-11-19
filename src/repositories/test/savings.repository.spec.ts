import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SavingsRepository } from '../savings.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        savingsGoal: {
            create: vi.fn(),
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
            delete: vi.fn(),
            aggregate: vi.fn(),
        }
    }
}))

describe('SavingsRepository', () => {
    let sut: SavingsRepository

    beforeEach(() => {
        sut = new SavingsRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.savingsGoal.create with correct data', async () => {
            const data = { name: 'Emergency', targetAmount: 10000 as any, currentAmount: 500 as any, userId: 'user-id', cardId: 'card-1' }
            const mockSavings = { id: 'savings-1', ...data }

            vi.mocked(prisma.savingsGoal.create).mockResolvedValueOnce(mockSavings as any)

            const result = await sut.create(data)

            expect(prisma.savingsGoal.create).toHaveBeenCalledWith({
                data,
                include: { card: true, pluggyInvestments: { select: { id: true, name: true } }, goalAllocations: { select: { goalId: true, amount: true, goal: { select: { id: true, name: true } } } }, investmentAllocations: { select: { amount: true, investment: { select: { id: true, name: true } } } }, sources: { select: { id: true, name: true, amount: true, updatedAt: true }, orderBy: { createdAt: 'asc' } } },
            })
            expect(result).toEqual(mockSavings)
        })
    })

    describe('findAll', () => {
        it('should call prisma.savingsGoal.findMany with correct parameters', async () => {
            const mockSavings = [{ id: 'savings-1' }]

            vi.mocked(prisma.savingsGoal.findMany).mockResolvedValueOnce(mockSavings as any)

            const result = await sut.findAll('user-id')

            expect(prisma.savingsGoal.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                include: { card: true, pluggyInvestments: { select: { id: true, name: true } }, goalAllocations: { select: { goalId: true, amount: true, goal: { select: { id: true, name: true } } } }, investmentAllocations: { select: { amount: true, investment: { select: { id: true, name: true } } } }, sources: { select: { id: true, name: true, amount: true, updatedAt: true }, orderBy: { createdAt: 'asc' } } },
                orderBy: { createdAt: 'desc' },
            })
            expect(result).toEqual(mockSavings)
        })
    })

    describe('findAllForCouple', () => {
        it('should build an OR where clause combining the couple account and isCasal-tagged partner savings', async () => {
            const mockSavings = [{ id: 'savings-1' }]

            vi.mocked(prisma.savingsGoal.findMany).mockResolvedValueOnce(mockSavings as any)

            const result = await sut.findAllForCouple('couple-id', ['partner-a', 'partner-b'])

            expect(prisma.savingsGoal.findMany).toHaveBeenCalledWith({
                where: {
                    OR: [
                        { userId: 'couple-id' },
                        { userId: { in: ['partner-a', 'partner-b'] }, isCasal: true },
                    ],
                },
                include: { card: true, pluggyInvestments: { select: { id: true, name: true } }, goalAllocations: { select: { goalId: true, amount: true, goal: { select: { id: true, name: true } } } }, investmentAllocations: { select: { amount: true, investment: { select: { id: true, name: true } } } }, sources: { select: { id: true, name: true, amount: true, updatedAt: true }, orderBy: { createdAt: 'asc' } } },
                orderBy: { createdAt: 'desc' },
            })
            expect(result).toEqual(mockSavings)
        })
    })

    describe('findById', () => {
        it('should call prisma.savingsGoal.findUnique with correct id', async () => {
            const mockSavings = { id: 'savings-1' }

            vi.mocked(prisma.savingsGoal.findUnique).mockResolvedValueOnce(mockSavings as any)

            const result = await sut.findById('savings-1')

            expect(prisma.savingsGoal.findUnique).toHaveBeenCalledWith({
                where: { id: 'savings-1' },
                include: { card: true, pluggyInvestments: { select: { id: true, name: true } }, goalAllocations: { select: { goalId: true, amount: true, goal: { select: { id: true, name: true } } } }, investmentAllocations: { select: { amount: true, investment: { select: { id: true, name: true } } } }, sources: { select: { id: true, name: true, amount: true, updatedAt: true }, orderBy: { createdAt: 'asc' } } },
            })
            expect(result).toEqual(mockSavings)
        })
    })

    describe('update', () => {
        it('should call prisma.savingsGoal.update with correct data', async () => {
            const data = { name: 'Updated Savings' }
            const mockSavings = { id: 'savings-1', name: 'Updated Savings' }

            vi.mocked(prisma.savingsGoal.update).mockResolvedValueOnce(mockSavings as any)

            const result = await sut.update('savings-1', data)

            expect(prisma.savingsGoal.update).toHaveBeenCalledWith({
                where: { id: 'savings-1' },
                data,
                include: { card: true, pluggyInvestments: { select: { id: true, name: true } }, goalAllocations: { select: { goalId: true, amount: true, goal: { select: { id: true, name: true } } } }, investmentAllocations: { select: { amount: true, investment: { select: { id: true, name: true } } } }, sources: { select: { id: true, name: true, amount: true, updatedAt: true }, orderBy: { createdAt: 'asc' } } },
            })
            expect(result).toEqual(mockSavings)
        })
    })

    describe('delete', () => {
        it('should call prisma.savingsGoal.delete with correct id', async () => {
            const mockSavings = { id: 'savings-1' }

            vi.mocked(prisma.savingsGoal.delete).mockResolvedValueOnce(mockSavings as any)

            const result = await sut.delete('savings-1')

            expect(prisma.savingsGoal.delete).toHaveBeenCalledWith({ where: { id: 'savings-1' } })
            expect(result).toEqual(mockSavings)
        })
    })

    describe('getTotalByUserId', () => {
        it('should return aggregated sum of currentAmount', async () => {
            vi.mocked(prisma.savingsGoal.aggregate).mockResolvedValueOnce({
                _sum: { currentAmount: 5000 }
            } as any)

            const result = await sut.getTotalByUserId('user-id')

            expect(prisma.savingsGoal.aggregate).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                _sum: { currentAmount: true },
            })
            expect(result).toBe(5000)
        })

        it('should return 0 if no sum is returned', async () => {
            vi.mocked(prisma.savingsGoal.aggregate).mockResolvedValueOnce({
                _sum: { currentAmount: null }
            } as any)

            const result = await sut.getTotalByUserId('user-id')

            expect(result).toBe(0)
        })
    })

    describe('reassignCard', () => {
        it('should move every savings goal from one card to another', async () => {
            vi.mocked(prisma.savingsGoal.updateMany).mockResolvedValueOnce({ count: 2 } as any)

            const result = await sut.reassignCard('user-id', 'card-old', 'card-new')

            expect(prisma.savingsGoal.updateMany).toHaveBeenCalledWith({
                where: { userId: 'user-id', cardId: 'card-old' },
                data: { cardId: 'card-new' },
            })
            expect(result.count).toBe(2)
        })
    })
})
