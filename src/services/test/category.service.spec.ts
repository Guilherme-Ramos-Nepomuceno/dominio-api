import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { CategoryService } from '../category.service'
import { ICategoryRepository } from '../../types/protocols/category-repository.protocol'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../../types/protocols/family-repository.protocol'
import { AppError } from '../../errors/AppError'
import { Category, User } from '@prisma/client'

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

const mockCategory: Category = {
    id: 'category-1',
    name: 'Food',
    color: '#FF0000',
    type: 'EXPENSE',
    icon: 'food-icon',
    userId: 'user-id',
    createdAt: mockDate,
    updatedAt: mockDate
}

describe('CategoryService', () => {
    let mockCategoryRepository: Mocked<ICategoryRepository>
    let mockUserRepository: Mocked<IUserRepository>
    let mockFamilyRepository: Mocked<IFamilyRepository>
    let sut: CategoryService

    beforeEach(() => {
        mockCategoryRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllByUserIds: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            hasTransactions: vi.fn(),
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

        sut = new CategoryService(mockCategoryRepository, mockUserRepository, mockFamilyRepository)
    })

    describe('create', () => {
        it('should create a category successfully', async () => {
            mockCategoryRepository.create.mockResolvedValueOnce(mockCategory)
            const input = {
                name: 'Food',
                color: '#FF0000',
                type: 'EXPENSE' as const,
                icon: 'food-icon'
            }

            const result = await sut.create('user-id', input)

            expect(mockCategoryRepository.create).toHaveBeenCalledWith({ ...input, groupId: null, userId: 'user-id' })
            expect(result).toEqual(mockCategory)
        })
    })

    describe('findAll', () => {
        it('should return all categories for user', async () => {
            mockCategoryRepository.findAll.mockResolvedValueOnce([mockCategory])

            const result = await sut.findAll('user-id')

            expect(mockCategoryRepository.findAll).toHaveBeenCalledWith('user-id')
            expect(result).toEqual([mockCategory])
        })

        it('should aggregate the couple account own categories with both partners categories', async () => {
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
            mockCategoryRepository.findAllByUserIds.mockResolvedValueOnce([mockCategory])

            const result = await sut.findAll('couple-id')

            expect(mockCategoryRepository.findAllByUserIds).toHaveBeenCalledWith(['couple-id', 'partner-a', 'partner-b'])
            expect(mockCategoryRepository.findAll).not.toHaveBeenCalled()
            expect(result).toEqual([mockCategory])
        })
    })

    describe('findById', () => {
        it('should throw AppError if category is not found', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Categoria não encontrada', 404))
        })

        it('should throw AppError if category does not belong to user', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce({ ...mockCategory, userId: 'other-user' })

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Categoria não encontrada', 404))
        })

        it('should return category on success', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(mockCategory)

            const result = await sut.findById('user-id', 'category-1')

            expect(result).toEqual(mockCategory)
        })
    })

    describe('update', () => {
        it('should throw AppError if category is not found or unauthorized', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.update('user-id', 'invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Categoria não encontrada', 404))
        })

        it('should update category on success', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(mockCategory)
            mockCategoryRepository.update.mockResolvedValueOnce({ ...mockCategory, name: 'New Name' })

            const result = await sut.update('user-id', 'category-1', { name: 'New Name' })

            expect(mockCategoryRepository.update).toHaveBeenCalledWith('category-1', { name: 'New Name' })
            expect(result.name).toBe('New Name')
        })
    })

    describe('delete', () => {
        it('should throw AppError if category is not found or unauthorized', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.delete('user-id', 'invalid-id')).rejects.toThrow(new AppError('Categoria não encontrada', 404))
        })

        it('should throw AppError if category has linked transactions', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(mockCategory)
            mockCategoryRepository.hasTransactions.mockResolvedValueOnce(true)

            await expect(sut.delete('user-id', 'category-1')).rejects.toThrow(new AppError('Não é possível excluir uma categoria que possui transações vinculadas', 400))
        })

        it('should delete category on success', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce(mockCategory)
            mockCategoryRepository.hasTransactions.mockResolvedValueOnce(false)
            mockCategoryRepository.delete.mockResolvedValueOnce(mockCategory)

            await sut.delete('user-id', 'category-1')

            expect(mockCategoryRepository.delete).toHaveBeenCalledWith('category-1')
        })
    })
})
