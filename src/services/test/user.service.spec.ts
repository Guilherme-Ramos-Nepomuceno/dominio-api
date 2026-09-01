import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { UserService } from '../user.service'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { AppError } from '../../errors/AppError'
import { User } from '@prisma/client'

const mockDate = new Date()

const mockUser: User = {
    id: 'user-id',
    email: 'test@example.com',
    passwordHash: 'hashed-password',
    name: 'Test User',
    createdAt: mockDate,
    updatedAt: mockDate,
    accountType: 'PERSONAL',
    familyId: null,
}

describe('UserService', () => {
    let mockUserRepository: Mocked<IUserRepository>
    let sut: UserService

    beforeEach(() => {
        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        sut = new UserService(mockUserRepository)
    })

    describe('getProfile', () => {
        it('should throw AppError if user is not found', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.getProfile('invalid-id')).rejects.toThrow(new AppError('Usuário não encontrado', 404))
        })

        it('should return user profile on success', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)

            const response = await sut.getProfile('user-id')

            expect(response).toEqual({
                id: mockUser.id,
                email: mockUser.email,
                name: mockUser.name,
                createdAt: mockUser.createdAt
            })
            expect(mockUserRepository.findById).toHaveBeenCalledWith('user-id')
        })

        it('should return user profile with null name if undefined', async () => {
            const userWithoutName = { ...mockUser, name: null }
            mockUserRepository.findById.mockResolvedValueOnce(userWithoutName)

            const response = await sut.getProfile('user-id')

            expect(response.name).toBeNull()
        })
    })

    describe('updateProfile', () => {
        it('should throw AppError if user is not found', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.updateProfile('invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Usuário não encontrado', 404))
        })

        it('should throw AppError if email is already in use by another user', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)
            const otherUser = { ...mockUser, id: 'other-id' }
            mockUserRepository.findByEmail.mockResolvedValueOnce(otherUser) // Another user has this email

            await expect(sut.updateProfile('user-id', { email: 'other@example.com' })).rejects.toThrow(new AppError('E-mail já em uso', 409))
        })

        it('should update user and return profile on success', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)

            const updatedUser = { ...mockUser, name: 'Updated Name' }
            mockUserRepository.update.mockResolvedValueOnce(updatedUser)

            const response = await sut.updateProfile('user-id', { name: 'Updated Name' })

            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { name: 'Updated Name' })
            expect(response.name).toBe('Updated Name')
        })

        it('should update user and return profile on success with null name and new available email', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)
            mockUserRepository.findByEmail.mockResolvedValueOnce(null)

            const updatedUser = { ...mockUser, name: null, email: 'new@example.com' }
            mockUserRepository.update.mockResolvedValueOnce(updatedUser)

            const response = await sut.updateProfile('user-id', { email: 'new@example.com' })

            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { email: 'new@example.com' })
            expect(response.name).toBeNull()
            expect(response.email).toBe('new@example.com')
        })
    })

    describe('deleteAccount', () => {
        it('should throw AppError if user is not found', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.deleteAccount('invalid-id')).rejects.toThrow(new AppError('Usuário não encontrado', 404))
        })

        it('should delete user if found', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)
            mockUserRepository.delete.mockResolvedValueOnce(mockUser)

            await sut.deleteAccount('user-id')

            expect(mockUserRepository.delete).toHaveBeenCalledWith('user-id')
        })
    })
})
