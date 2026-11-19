import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { SavingsService } from '../savings.service'
import { ISavingsRepository, SavingsWithCard } from '../../types/protocols/savings-repository.protocol'
import { ICardRepository } from '../../types/protocols/card-repository.protocol'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../../types/protocols/family-repository.protocol'
import { AppError } from '../../errors/AppError'
import { SavingsGoal, Card, User } from '@prisma/client'

const mockDate = new Date()

const mockPersonalUser: User = {
    id: 'user-id',
    email: 'user@test.com',
    name: 'User',
    passwordHash: 'hash',
    createdAt: mockDate,
    updatedAt: mockDate,
    accountType: 'PERSONAL',
    familyId: null,
}

const mockCard: Card = {
    id: 'card-1',
    name: 'Vault Card',
    userId: 'user-id',
    bankName: 'Nubank',
    lastDigits: '1234',
    hasCredit: false,
    hasDebit: true,
    kind: 'CARD',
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
    icon: 'PiggyBank',
    cardId: 'card-1',
    userId: 'user-id',
    createdAt: mockDate,
    updatedAt: mockDate,
    card: mockCard
}

describe('SavingsService', () => {
    let mockSavingsRepository: Mocked<ISavingsRepository>
    let mockCardRepository: Mocked<ICardRepository>
    let mockUserRepository: Mocked<IUserRepository>
    let mockFamilyRepository: Mocked<IFamilyRepository>
    let sut: SavingsService
    let mockComposition: any

    beforeEach(() => {
        mockSavingsRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllForCouple: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            getTotalByUserId: vi.fn(),
        }

        mockCardRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn().mockResolvedValue(mockPersonalUser),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockFamilyRepository = {
            createFamily: vi.fn(),
            findFamilyById: vi.fn(),
            countPersonalMembers: vi.fn(),
            findCoupleAccount: vi.fn(),
            createInvite: vi.fn(),
            findPendingInviteByFamilyId: vi.fn(),
            findInviteByToken: vi.fn(),
            updateInvite: vi.fn(),
        }

        mockComposition = { releaseGoalInvestments: vi.fn().mockResolvedValue(undefined) } as any
        sut = new SavingsService(mockSavingsRepository, mockCardRepository, mockUserRepository, mockFamilyRepository, mockComposition)
    })

    describe('create', () => {
        it('should create savings successfully', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, savings: [] } as any)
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

        it('should throw AppError if the card has no debit capability', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, hasDebit: false, hasCredit: true, savings: [] } as any)
            const input = {
                name: 'Emergency',
                targetAmount: 10000,
                currentAmount: 500,
                cardId: 'card-1'
            }

            await expect(sut.create('user-id', input)).rejects.toThrow(AppError)
            expect(mockSavingsRepository.create).not.toHaveBeenCalled()
        })

        it('cria só com o nome, sem cartão (não consulta cartão)', async () => {
            mockSavingsRepository.create.mockResolvedValueOnce(mockSavingsWithCard)

            await sut.create('user-id', { name: 'Viagem' })

            expect(mockCardRepository.findById).not.toHaveBeenCalled()
            expect(mockSavingsRepository.create).toHaveBeenCalledWith({ name: 'Viagem', userId: 'user-id' })
        })
    })

    describe('findAll', () => {
        it('should return all savings for user', async () => {
            mockSavingsRepository.findAll.mockResolvedValueOnce([mockSavingsWithCard])

            const result = await sut.findAll('user-id')

            expect(mockSavingsRepository.findAll).toHaveBeenCalledWith('user-id')
            expect(result).toEqual([mockSavingsWithCard])
        })

        it('should aggregate the couple account own savings with isCasal-tagged ones from both partners', async () => {
            mockUserRepository.findById.mockResolvedValueOnce({ ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE', familyId: 'family-1' })
            mockFamilyRepository.findFamilyById.mockResolvedValueOnce({
                id: 'family-1',
                name: 'Família',
                createdAt: mockDate,
                users: [
                    { ...mockPersonalUser, id: 'partner-a' },
                    { ...mockPersonalUser, id: 'partner-b' },
                    { ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE' },
                ],
            })
            mockSavingsRepository.findAllForCouple.mockResolvedValueOnce([mockSavingsWithCard])

            const result = await sut.findAll('couple-id')

            expect(mockSavingsRepository.findAllForCouple).toHaveBeenCalledWith('couple-id', ['partner-a', 'partner-b'])
            expect(mockSavingsRepository.findAll).not.toHaveBeenCalled()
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

        it('não deixa o saldo cair abaixo do que está separado para objetivos', async () => {
            const allocated = { ...mockSavingsWithCard, currentAmount: 1000 as any, goalAllocations: [{ goalId: 'g1', amount: 600 as any, goal: { id: 'g1', name: 'Viagem' } }] }
            mockSavingsRepository.findById.mockResolvedValueOnce(allocated as any)

            await expect(sut.update('user-id', 'savings-1', { currentAmount: 500 })).rejects.toMatchObject({ statusCode: 400 })
            expect(mockSavingsRepository.update).not.toHaveBeenCalled()
        })

        it('aceita saldo igual ao separado para objetivos', async () => {
            const allocated = { ...mockSavingsWithCard, currentAmount: 1000 as any, goalAllocations: [{ goalId: 'g1', amount: 600 as any, goal: { id: 'g1', name: 'Viagem' } }] }
            mockSavingsRepository.findById.mockResolvedValueOnce(allocated as any)
            mockSavingsRepository.update.mockResolvedValueOnce(allocated as any)

            await sut.update('user-id', 'savings-1', { currentAmount: 600 })

            expect(mockSavingsRepository.update).toHaveBeenCalledWith('savings-1', { currentAmount: 600 })
        })

        it('não aceita saldo digitado menor que a parte que vem do banco', async () => {
            const withBank = { ...mockSavingsWithCard, currentAmount: 800 as any, investmentAllocations: [{ amount: 600 as any, investment: { id: 'pi-1', name: 'LCI' } }] }
            mockSavingsRepository.findById.mockResolvedValueOnce(withBank)
            await expect(sut.update('user-id', 'savings-1', { currentAmount: 500 })).rejects.toMatchObject({ statusCode: 400 })
            expect(mockSavingsRepository.update).not.toHaveBeenCalled()
        })

        it('aceita saldo digitado que cobre a parte do banco (o resto é o que a pessoa guarda por fora)', async () => {
            const withBank = { ...mockSavingsWithCard, currentAmount: 800 as any, investmentAllocations: [{ amount: 600 as any, investment: { id: 'pi-1', name: 'LCI' } }] }
            mockSavingsRepository.findById.mockResolvedValueOnce(withBank)
            mockSavingsRepository.update.mockResolvedValueOnce(withBank)
            await sut.update('user-id', 'savings-1', { currentAmount: 900 })
            expect(mockSavingsRepository.update).toHaveBeenCalledWith('savings-1', { currentAmount: 900 })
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

        it('devolve a parte dos investimentos para Guardado antes de excluir', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(mockSavingsWithCard)
            mockSavingsRepository.delete.mockResolvedValueOnce(mockSavingsWithCard)

            await sut.delete('user-id', 'savings-1')

            expect(mockComposition.releaseGoalInvestments).toHaveBeenCalledWith('user-id', 'savings-1')
        })

        it('a reserva Guardado não pode ser excluída', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce({ ...mockSavingsWithCard, isDefault: true } as any)

            await expect(sut.delete('user-id', 'savings-1')).rejects.toMatchObject({ statusCode: 400 })
            expect(mockSavingsRepository.delete).not.toHaveBeenCalled()
        })
    })
})
