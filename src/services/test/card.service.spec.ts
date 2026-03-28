import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { CardService } from '../card.service'
import { ICardRepository, CardWithSavings } from '../../types/protocols/card-repository.protocol'
import { IStatsRepository } from '../../types/protocols/stats-repository.protocol'
import { AppError } from '../../errors/AppError'
import { Card } from '@prisma/client'

const mockDate = new Date()

const mockCard: Card = {
    id: 'card-1',
    name: 'My Custom Card',
    userId: 'user-id',
    bankName: 'Nubank',
    lastDigits: '1234',
    type: 'CREDIT',
    color: '#000000',
    limit: null,
    dueDate: 10,
    createdAt: mockDate,
    updatedAt: mockDate
}

const mockCardWithSavings: CardWithSavings = {
    ...mockCard,
    savings: []
}

describe('CardService', () => {
    let mockCardRepository: Mocked<ICardRepository>
    let mockStatsRepository: Mocked<IStatsRepository>
    let sut: CardService

    beforeEach(() => {
        mockCardRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockStatsRepository = {
            getMonthlyTransactions: vi.fn(),
            getAllTransactionsByCard: vi.fn(),
            getCardsByUserId: vi.fn(),
            getSavingsTotals: vi.fn(),
            getAccountBalance: vi.fn(),
        }

        sut = new CardService(mockCardRepository, mockStatsRepository)
    })

    describe('create', () => {
        it('should create a card successfully', async () => {
            mockCardRepository.create.mockResolvedValueOnce(mockCard)
            const input = {
                name: 'My Custom Card',
                bankName: 'Nubank',
                lastDigits: '1234',
                type: 'CREDIT' as const,
                color: '#000000',
                dueDate: 10
            }

            const result = await sut.create('user-id', input)

            expect(mockCardRepository.create).toHaveBeenCalledWith({ ...input, userId: 'user-id' })
            expect(result).toEqual(mockCard)
        })
    })

    describe('findAll', () => {
        it('should return processed cards with expenses for CREDIT cards', async () => {
            mockCardRepository.findAll.mockResolvedValueOnce([
                { ...mockCard, type: 'CREDIT', savings: [] },
                { ...mockCard, id: 'card-2', type: 'DEBIT', savings: [] }
            ])

            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([
                { amount: 100, cardId: 'card-1', category: { type: 'EXPENSE' } } as any,
                { amount: 50, cardId: 'card-1', category: { type: 'INCOME' } } as any
            ])
            mockStatsRepository.getAccountBalance.mockResolvedValueOnce(500)

            const result = await sut.findAll('user-id')

            expect(result).toHaveLength(2)

            // assertions on CREDIT card logic
            expect(result[0].id).toBe('card-1')
            expect(result[0].spentAmount).toBe(100) // only EXPENSE is summed
            expect(result[0].calculatedBalance).toBe(0)

            // assertions on DEBIT card logic
            expect(result[1].id).toBe('card-2')
            expect(result[1].spentAmount).toBe(0)
            expect(result[1].calculatedBalance).toBe(500)
        })
    })

    describe('findById', () => {
        it('should throw AppError if card is not found', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should throw AppError if card does not belong to user', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCardWithSavings, userId: 'other-user' })

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should return card on success', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCardWithSavings)

            const result = await sut.findById('user-id', 'card-1')

            expect(result).toEqual(mockCardWithSavings)
        })
    })

    describe('update', () => {
        it('should throw AppError if card is not found or unauthorized', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.update('user-id', 'invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should update card on success', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCardWithSavings)
            mockCardRepository.update.mockResolvedValueOnce({ ...mockCard, name: 'New Name' })

            const result = await sut.update('user-id', 'card-1', { name: 'New Name' })

            expect(mockCardRepository.update).toHaveBeenCalledWith('card-1', { name: 'New Name' })
            expect(result.name).toBe('New Name')
        })
    })

    describe('delete', () => {
        it('should throw AppError if card is not found or unauthorized', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.delete('user-id', 'invalid-id')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should delete card on success', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCardWithSavings)
            mockCardRepository.delete.mockResolvedValueOnce(mockCard)

            await sut.delete('user-id', 'card-1')

            expect(mockCardRepository.delete).toHaveBeenCalledWith('card-1')
        })
    })
})
