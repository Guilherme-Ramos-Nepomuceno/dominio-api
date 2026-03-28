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
        }
    }
}))

describe('GoalRepository', () => {
    let sut: GoalRepository

    beforeEach(() => {
        sut = new GoalRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.goal.create with correct data', async () => {
            const data = { name: 'Travel', targetAmount: 5000 as any, currentAmount: 1000 as any, userId: 'user-id' }
            const mockGoal = { id: 'goal-1', ...data }

            vi.mocked(prisma.goal.create).mockResolvedValueOnce(mockGoal as any)

            const result = await sut.create(data)

            expect(prisma.goal.create).toHaveBeenCalledWith({ data })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('findAll', () => {
        it('should call prisma.goal.findMany with correct parameters', async () => {
            const mockGoals = [{ id: 'goal-1' }]

            vi.mocked(prisma.goal.findMany).mockResolvedValueOnce(mockGoals as any)

            const result = await sut.findAll('user-id')

            expect(prisma.goal.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                orderBy: { createdAt: 'desc' },
            })
            expect(result).toEqual(mockGoals)
        })
    })

    describe('findById', () => {
        it('should call prisma.goal.findUnique with correct id', async () => {
            const mockGoal = { id: 'goal-1' }

            vi.mocked(prisma.goal.findUnique).mockResolvedValueOnce(mockGoal as any)

            const result = await sut.findById('goal-1')

            expect(prisma.goal.findUnique).toHaveBeenCalledWith({ where: { id: 'goal-1' } })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('update', () => {
        it('should call prisma.goal.update with correct data', async () => {
            const data = { name: 'Updated Goal' }
            const mockGoal = { id: 'goal-1', name: 'Updated Goal' }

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
})
