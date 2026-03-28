import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { GoalService } from '../goal.service'
import { IGoalRepository } from '../../types/protocols/goal-repository.protocol'
import { AppError } from '../../errors/AppError'
import { Goal } from '@prisma/client'

const mockDate = new Date()

const mockGoal: Goal = {
    id: 'goal-1',
    name: 'Travel',
    targetAmount: 5000 as any,
    currentAmount: 1000 as any,
    icon: null,
    deadline: mockDate,
    userId: 'user-id',
    createdAt: mockDate,
    updatedAt: mockDate
}

describe('GoalService', () => {
    let mockGoalRepository: Mocked<IGoalRepository>
    let sut: GoalService

    beforeEach(() => {
        mockGoalRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        sut = new GoalService(mockGoalRepository)
    })

    describe('create', () => {
        it('should create a goal successfully', async () => {
            mockGoalRepository.create.mockResolvedValueOnce(mockGoal)
            const input = {
                name: 'Travel',
                targetAmount: 5000,
                currentAmount: 1000,
                deadline: mockDate
            }

            const result = await sut.create('user-id', input)

            expect(mockGoalRepository.create).toHaveBeenCalledWith({ ...input, userId: 'user-id' })
            expect(result).toEqual(mockGoal)
        })
    })

    describe('findAll', () => {
        it('should return all goals for user', async () => {
            mockGoalRepository.findAll.mockResolvedValueOnce([mockGoal])

            const result = await sut.findAll('user-id')

            expect(mockGoalRepository.findAll).toHaveBeenCalledWith('user-id')
            expect(result).toEqual([mockGoal])
        })
    })

    describe('findById', () => {
        it('should throw AppError if goal is not found', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Meta não encontrada', 404))
        })

        it('should throw AppError if goal does not belong to user', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce({ ...mockGoal, userId: 'other-user' })

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Meta não encontrada', 404))
        })

        it('should return goal on success', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(mockGoal)

            const result = await sut.findById('user-id', 'goal-1')

            expect(result).toEqual(mockGoal)
        })
    })

    describe('update', () => {
        it('should throw AppError if goal is not found or unauthorized', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.update('user-id', 'invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Meta não encontrada', 404))
        })

        it('should update goal on success', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(mockGoal)
            mockGoalRepository.update.mockResolvedValueOnce({ ...mockGoal, name: 'New Name' })

            const result = await sut.update('user-id', 'goal-1', { name: 'New Name' })

            expect(mockGoalRepository.update).toHaveBeenCalledWith('goal-1', { name: 'New Name' })
            expect(result.name).toBe('New Name')
        })
    })

    describe('updateCurrentAmount', () => {
        it('should throw AppError if goal is not found or unauthorized', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.updateCurrentAmount('user-id', 'invalid-id', 2000)).rejects.toThrow(new AppError('Meta não encontrada', 404))
        })

        it('should update and return the goal current amount', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(mockGoal)
            mockGoalRepository.update.mockResolvedValueOnce({ ...mockGoal, currentAmount: 2000 as any })

            const result = await sut.updateCurrentAmount('user-id', 'goal-1', 2000)

            expect(mockGoalRepository.update).toHaveBeenCalledWith('goal-1', { currentAmount: 2000 })
            expect(result.currentAmount).toBe(2000 as any)
        })
    })

    describe('delete', () => {
        it('should throw AppError if goal is not found or unauthorized', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.delete('user-id', 'invalid-id')).rejects.toThrow(new AppError('Meta não encontrada', 404))
        })

        it('should delete goal on success', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(mockGoal)

            await sut.delete('user-id', 'goal-1')

            expect(mockGoalRepository.delete).toHaveBeenCalledWith('goal-1')
        })
    })
})
