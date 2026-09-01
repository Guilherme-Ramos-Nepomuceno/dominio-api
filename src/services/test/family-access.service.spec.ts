import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { FamilyAccessService } from '../family-access.service'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { AppError } from '../../errors/AppError'
import { User } from '@prisma/client'

const mockDate = new Date()

function makeUser(overrides: Partial<User>): User {
    return {
        id: 'user-id',
        email: 'test@example.com',
        passwordHash: 'hash',
        name: 'Test',
        createdAt: mockDate,
        updatedAt: mockDate,
        accountType: 'PERSONAL',
        familyId: null,
        ...overrides,
    }
}

describe('FamilyAccessService', () => {
    let mockUserRepository: Mocked<IUserRepository>
    let sut: FamilyAccessService

    beforeEach(() => {
        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        sut = new FamilyAccessService(mockUserRepository)
    })

    describe('canRead', () => {
        it('allows a user to read their own data', async () => {
            await expect(sut.canRead('user-1', 'user-1')).resolves.toBe(true)
            expect(mockUserRepository.findById).not.toHaveBeenCalled()
        })

        it('allows reading a partner in the same family', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'user-1', familyId: 'family-1' }))
                .mockResolvedValueOnce(makeUser({ id: 'user-2', familyId: 'family-1' }))

            await expect(sut.canRead('user-1', 'user-2')).resolves.toBe(true)
        })

        it('allows reading the couple account of the same family', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'user-1', familyId: 'family-1' }))
                .mockResolvedValueOnce(makeUser({ id: 'couple-1', familyId: 'family-1', accountType: 'COUPLE' }))

            await expect(sut.canRead('user-1', 'couple-1')).resolves.toBe(true)
        })

        it('denies reading someone outside the family', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'user-1', familyId: 'family-1' }))
                .mockResolvedValueOnce(makeUser({ id: 'user-2', familyId: 'family-2' }))

            await expect(sut.canRead('user-1', 'user-2')).resolves.toBe(false)
        })

        it('denies reading when requester has no family', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'user-1', familyId: null }))
                .mockResolvedValueOnce(makeUser({ id: 'user-2', familyId: null }))

            await expect(sut.canRead('user-1', 'user-2')).resolves.toBe(false)
        })

        it('denies reading when either user does not exist', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(makeUser({ id: 'user-2' }))

            await expect(sut.canRead('user-1', 'user-2')).resolves.toBe(false)
        })
    })

    describe('canWrite', () => {
        it('allows a user to write to their own data', async () => {
            await expect(sut.canWrite('user-1', 'user-1')).resolves.toBe(true)
            expect(mockUserRepository.findById).not.toHaveBeenCalled()
        })

        it('allows writing to the couple account of the same family', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'couple-1', familyId: 'family-1', accountType: 'COUPLE' }))
                .mockResolvedValueOnce(makeUser({ id: 'user-1', familyId: 'family-1' }))

            await expect(sut.canWrite('user-1', 'couple-1')).resolves.toBe(true)
        })

        it('denies writing to a partner personal account', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2', familyId: 'family-1', accountType: 'PERSONAL' }))

            await expect(sut.canWrite('user-1', 'user-2')).resolves.toBe(false)
        })

        it('denies writing to a couple account from a different family', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'couple-1', familyId: 'family-2', accountType: 'COUPLE' }))
                .mockResolvedValueOnce(makeUser({ id: 'user-1', familyId: 'family-1' }))

            await expect(sut.canWrite('user-1', 'couple-1')).resolves.toBe(false)
        })
    })

    describe('assertCanRead / assertCanWrite', () => {
        it('throws AppError 403 when read access is denied', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(null)

            await expect(sut.assertCanRead('user-1', 'user-2')).rejects.toThrow(new AppError('Acesso negado', 403))
        })

        it('throws AppError 403 when write access is denied', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2', accountType: 'PERSONAL' }))

            await expect(sut.assertCanWrite('user-1', 'user-2')).rejects.toThrow(new AppError('Acesso negado', 403))
        })

        it('resolves without throwing when access is allowed', async () => {
            await expect(sut.assertCanRead('user-1', 'user-1')).resolves.toBeUndefined()
            await expect(sut.assertCanWrite('user-1', 'user-1')).resolves.toBeUndefined()
        })
    })
})
