import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { UserService } from '../user.service'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { AppError } from '../../errors/AppError'
import { User } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { TERMS_VERSION } from '../../config/terms'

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
    termsVersion: null,
    termsAcceptedAt: null,
    tokenVersion: 0,
    isDemo: false,
    bankDirectInterestAt: null,
}

describe('UserService', () => {
    let mockUserRepository: Mocked<IUserRepository>
    let mockPluggy: { releaseAtPluggy: ReturnType<typeof vi.fn> }
    let sut: UserService

    beforeEach(() => {
        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            deleteAccount: vi.fn(),
        }
        mockPluggy = { releaseAtPluggy: vi.fn().mockResolvedValue(undefined) }

        sut = new UserService(mockUserRepository, mockPluggy)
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
                createdAt: mockUser.createdAt,
                termsVersion: null,
                isDemo: false,
                bankDirectInterestAt: null,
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
        const withPassword = async (password: string): Promise<User> => ({
            ...mockUser,
            passwordHash: await bcrypt.hash(password, 4),
        })

        it('should throw AppError if user is not found', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.updateProfile('invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Usuário não encontrado', 404))
        })

        it('should throw AppError if email is already in use by another user', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(await withPassword('certa'))
            const otherUser = { ...mockUser, id: 'other-id' }
            mockUserRepository.findByEmail.mockResolvedValueOnce(otherUser) // Another user has this email

            await expect(sut.updateProfile('user-id', { email: 'other@example.com', currentPassword: 'certa' })).rejects.toThrow(new AppError('E-mail já em uso', 409))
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
            mockUserRepository.findById.mockResolvedValueOnce(await withPassword('certa'))
            mockUserRepository.findByEmail.mockResolvedValueOnce(null)

            const updatedUser = { ...mockUser, name: null, email: 'new@example.com' }
            mockUserRepository.update.mockResolvedValueOnce(updatedUser)

            const response = await sut.updateProfile('user-id', { email: 'new@example.com', currentPassword: 'certa' })

            // A senha confere a troca, mas não vai para o banco.
            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { email: 'new@example.com' })
            expect(response.name).toBeNull()
            expect(response.email).toBe('new@example.com')
        })

        it('pede a senha para trocar o e-mail', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(await withPassword('certa'))

            await expect(sut.updateProfile('user-id', { email: 'admin@example.com' })).rejects.toThrow(
                new AppError('Confirme sua senha para trocar o e-mail', 400),
            )
            expect(mockUserRepository.update).not.toHaveBeenCalled()
        })

        it('recusa a troca de e-mail com a senha errada, com 403 para o front não tratar como sessão vencida', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(await withPassword('certa'))

            await expect(sut.updateProfile('user-id', { email: 'admin@example.com', currentPassword: 'errada' })).rejects.toThrow(
                new AppError('Senha incorreta', 403),
            )
            expect(mockUserRepository.findByEmail).not.toHaveBeenCalled()
            expect(mockUserRepository.update).not.toHaveBeenCalled()
        })

        it('não pede senha quando o e-mail enviado é o mesmo de hoje', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)
            mockUserRepository.update.mockResolvedValueOnce({ ...mockUser, name: 'Outro Nome' })

            await sut.updateProfile('user-id', { name: 'Outro Nome', email: mockUser.email })

            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { name: 'Outro Nome', email: mockUser.email })
        })
    })

    describe('acceptTerms', () => {
        it('grava a versão vigente e a data', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)
            mockUserRepository.update.mockResolvedValueOnce({ ...mockUser, termsVersion: TERMS_VERSION, termsAcceptedAt: mockDate })

            const response = await sut.acceptTerms('user-id', TERMS_VERSION)

            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { termsVersion: TERMS_VERSION, termsAcceptedAt: expect.any(Date) })
            expect(response.termsVersion).toBe(TERMS_VERSION)
        })

        it('recusa aceitar uma versão que não é a vigente', async () => {
            await expect(sut.acceptTerms('user-id', '2000-01-01')).rejects.toMatchObject({ statusCode: 409 })
            expect(mockUserRepository.update).not.toHaveBeenCalled()
        })
    })

    describe('registerBankDirectInterest', () => {
        it('grava a data do pedido na primeira vez', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(mockUser)
            mockUserRepository.findById.mockResolvedValueOnce({ ...mockUser, bankDirectInterestAt: mockDate })

            const response = await sut.registerBankDirectInterest('user-id')

            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { bankDirectInterestAt: expect.any(Date) })
            expect(response.bankDirectInterestAt).toEqual(mockDate)
        })

        it('pedir de novo não troca a data do primeiro pedido', async () => {
            const asked = new Date('2026-11-01T00:00:00Z')
            mockUserRepository.findById.mockResolvedValue({ ...mockUser, bankDirectInterestAt: asked })

            const response = await sut.registerBankDirectInterest('user-id')

            expect(mockUserRepository.update).not.toHaveBeenCalled()
            expect(response.bankDirectInterestAt).toEqual(asked)
        })
    })

    describe('deleteAccount', () => {
        const withPassword = async (password: string): Promise<User> => ({
            ...mockUser,
            passwordHash: await bcrypt.hash(password, 4),
        })

        it('should throw AppError if user is not found', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.deleteAccount('invalid-id', 'senha')).rejects.toThrow(new AppError('Usuário não encontrado', 404))
        })

        it('recusa senha errada sem apagar nada', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(await withPassword('certa'))

            await expect(sut.deleteAccount('user-id', 'errada')).rejects.toThrow(new AppError('Senha incorreta', 403))
            expect(mockPluggy.releaseAtPluggy).not.toHaveBeenCalled()
            expect(mockUserRepository.deleteAccount).not.toHaveBeenCalled()
        })

        it('não exclui a conta do casal diretamente', async () => {
            mockUserRepository.findById.mockResolvedValueOnce({ ...(await withPassword('certa')), accountType: 'COUPLE' })

            await expect(sut.deleteAccount('user-id', 'certa')).rejects.toThrow(new AppError('A conta do casal não pode ser excluída diretamente', 403))
            expect(mockUserRepository.deleteAccount).not.toHaveBeenCalled()
        })

        it('desliga a Pluggy e depois apaga a conta', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(await withPassword('certa'))
            const order: string[] = []
            mockPluggy.releaseAtPluggy.mockImplementationOnce(async () => { order.push('pluggy') })
            mockUserRepository.deleteAccount.mockImplementationOnce(async () => { order.push('delete') })

            await sut.deleteAccount('user-id', 'certa')

            expect(mockPluggy.releaseAtPluggy).toHaveBeenCalledWith('user-id')
            expect(mockUserRepository.deleteAccount).toHaveBeenCalledWith('user-id')
            expect(order).toEqual(['pluggy', 'delete'])
        })
    })
})
