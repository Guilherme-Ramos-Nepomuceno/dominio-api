import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GoalRepository } from '../goal.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        goal: {
            create: vi.fn(),
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        goalAllocation: {
            aggregate: vi.fn(),
            upsert: vi.fn(),
            deleteMany: vi.fn(),
        },
    }
}))

const ALLOCATIONS_INCLUDE = {
    allocations: {
        include: { savingsGoal: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'asc' },
    },
}

describe('GoalRepository', () => {
    let sut: GoalRepository

    beforeEach(() => {
        sut = new GoalRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.goal.create with correct data', async () => {
            const data = { name: 'Travel', targetAmount: 5000 as any, userId: 'user-id' }
            const mockGoal = { id: 'goal-1', ...data }

            vi.mocked(prisma.goal.create).mockResolvedValueOnce(mockGoal as any)

            const result = await sut.create(data)

            expect(prisma.goal.create).toHaveBeenCalledWith({ data })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('findAll', () => {
        it('should call prisma.goal.findMany with the allocations included', async () => {
            const mockGoals = [{ id: 'goal-1', userId: 'user-id', allocations: [] }]
            vi.mocked(prisma.goal.findMany).mockResolvedValueOnce(mockGoals as any)

            const result = await sut.findAll('user-id')

            expect(prisma.goal.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                include: ALLOCATIONS_INCLUDE,
                orderBy: { createdAt: 'desc' },
            })
            expect(result).toEqual(mockGoals)
        })
    })

    describe('findById', () => {
        it('should call prisma.goal.findUnique with the allocations included', async () => {
            const mockGoal = { id: 'goal-1', allocations: [] }
            vi.mocked(prisma.goal.findUnique).mockResolvedValueOnce(mockGoal as any)

            const result = await sut.findById('goal-1')

            expect(prisma.goal.findUnique).toHaveBeenCalledWith({ where: { id: 'goal-1' }, include: ALLOCATIONS_INCLUDE })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('update', () => {
        it('should call prisma.goal.update with correct data', async () => {
            const data = { name: 'Trip' }
            const mockGoal = { id: 'goal-1', name: 'Trip' }
            vi.mocked(prisma.goal.update).mockResolvedValueOnce(mockGoal as any)

            const result = await sut.update('goal-1', data)

            expect(prisma.goal.update).toHaveBeenCalledWith({ where: { id: 'goal-1' }, data })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('delete', () => {
        it('should call prisma.goal.delete with correct id', async () => {
            const mockGoal = { id: 'goal-1' }
            vi.mocked(prisma.goal.delete).mockResolvedValueOnce(mockGoal as any)

            const result = await sut.delete('goal-1')

            expect(prisma.goal.delete).toHaveBeenCalledWith({ where: { id: 'goal-1' } })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('sumAllocatedFromSavings', () => {
        it('should sum the reserve allocations of the other goals', async () => {
            vi.mocked(prisma.goalAllocation.aggregate).mockResolvedValueOnce({ _sum: { amount: 300 } } as any)

            const total = await sut.sumAllocatedFromSavings('savings-1', 'goal-1')

            expect(prisma.goalAllocation.aggregate).toHaveBeenCalledWith({
                where: { savingsGoalId: 'savings-1', NOT: { goalId: 'goal-1' } },
                _sum: { amount: true },
            })
            expect(total).toBe(300)
        })

        it('should return 0 when there is no allocation', async () => {
            vi.mocked(prisma.goalAllocation.aggregate).mockResolvedValueOnce({ _sum: { amount: null } } as any)

            expect(await sut.sumAllocatedFromSavings('savings-1', 'goal-1')).toBe(0)
        })
    })

    describe('upsertAllocation', () => {
        it('should create or update the allocation of the reserve to the goal', async () => {
            await sut.upsertAllocation('goal-1', 'savings-1', 150)

            expect(prisma.goalAllocation.upsert).toHaveBeenCalledWith({
                where: { goalId_savingsGoalId: { goalId: 'goal-1', savingsGoalId: 'savings-1' } },
                create: { goalId: 'goal-1', savingsGoalId: 'savings-1', amount: 150 },
                update: { amount: 150 },
            })
        })
    })

    describe('deleteAllocation', () => {
        it('should remove the allocation of the reserve from the goal', async () => {
            await sut.deleteAllocation('goal-1', 'savings-1')

            expect(prisma.goalAllocation.deleteMany).toHaveBeenCalledWith({ where: { goalId: 'goal-1', savingsGoalId: 'savings-1' } })
        })
    })
})
