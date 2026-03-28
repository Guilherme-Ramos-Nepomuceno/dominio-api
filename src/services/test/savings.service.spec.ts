import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { SavingsService } from '../savings.service'
import { ISavingsRepository, SavingsWithCard } from '../../types/protocols/savings-repository.protocol'
import { AppError } from '../../errors/AppError'
import { SavingsGoal, Card } from '@prisma/client'

const mockDate = new Date()

const mockCard: Card = {
    id: 'card-1',
    name: 'Vault Card',
    userId: 'user-id',
    bankName: 'Nubank',
    lastDigits: '1234',
    type: 'DEBIT',
    color: '#000000',
    limit: null,
    dueDate: null,
    createdAt: mockDate,
    updatedAt: mockDate
}

const mockSavingsWithCard: SavingsWithCard = {
    id: 'savings-1',
    name: 'Emergency',
    targetAmount: 10000 as any,
    currentAmount: 500 as any,
    cardId: 'card-1',
    userId: 'user-id',
    createdAt: mockDate,
    updatedAt: mockDate,
    card: mockCard
}

describe('SavingsService', () => {
    let mockSavingsRepository: Mocked<ISavingsRepository>
    let sut: SavingsService

    beforeEach(() => {
        mockSavingsRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            getTotalByUserId: vi.fn(),
        }

        sut = new SavingsService(mockSavingsRepository)
    })

    describe('create', () => {
        it('should create savings successfully', async () => {
            mockSavingsRepository.create.mockResolvedValueOnce(mockSavingsWithCard)
            const input = {
                name: 'Emergency',
                targetAmount: 10000,
                currentAmount: 500,
                cardId: 'card-1'
            }

            const result = await sut.create('user-id', input)

            expect(mockSavingsRepository.create).toHaveBeenCalledWith({ ...input, userId: 'user-id' })
            expect(result).toEqual(mockSavingsWithCard)
        })
    })

    describe('findAll', () => {
        it('should return all savings for user', async () => {
            mockSavingsRepository.findAll.mockResolvedValueOnce([mockSavingsWithCard])

            const result = await sut.findAll('user-id')

            expect(mockSavingsRepository.findAll).toHaveBeenCalledWith('user-id')
            expect(result).toEqual([mockSavingsWithCard])
        })
    })

    describe('findById', () => {
        it('should throw AppError if savings is not found', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Reserva não encontrada', 404))
        })

        it('should throw AppError if savings does not belong to user', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce({ ...mockSavingsWithCard, userId: 'other-user' })

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Reserva não encontrada', 404))
        })

        it('should return savings on success', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(mockSavingsWithCard)

            const result = await sut.findById('user-id', 'savings-1')

            expect(result).toEqual(mockSavingsWithCard)
        })
    })

    describe('update', () => {
        it('should throw AppError if savings is not found or unauthorized', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.update('user-id', 'invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Reserva não encontrada', 404))
        })

        it('should update savings on success', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(mockSavingsWithCard)
            mockSavingsRepository.update.mockResolvedValueOnce({ ...mockSavingsWithCard, name: 'New Name' })

            const result = await sut.update('user-id', 'savings-1', { name: 'New Name' })

            expect(mockSavingsRepository.update).toHaveBeenCalledWith('savings-1', { name: 'New Name' })
            expect(result.name).toBe('New Name')
        })
    })

    describe('delete', () => {
        it('should throw AppError if savings is not found or unauthorized', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.delete('user-id', 'invalid-id')).rejects.toThrow(new AppError('Reserva não encontrada', 404))
        })

        it('should delete savings on success', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(mockSavingsWithCard)
            mockSavingsRepository.delete.mockResolvedValueOnce(mockSavingsWithCard)

            await sut.delete('user-id', 'savings-1')

            expect(mockSavingsRepository.delete).toHaveBeenCalledWith('savings-1')
        })
    })
})
