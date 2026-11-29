import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { AuthService } from '../auth.service'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { ICardRepository } from '../../types/protocols/card-repository.protocol'
import { AppError } from '../../errors/AppError'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { User } from '@prisma/client'
import { TERMS_VERSION } from '../../config/terms'

vi.mock('bcryptjs')
vi.mock('jsonwebtoken')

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
    termsVersion: '2026-11-29',
    termsAcceptedAt: mockDate,
    tokenVersion: 3,
}

describe('AuthService', () => {
    let mockUserRepository: Mocked<IUserRepository>
    let mockCardRepository: Mocked<ICardRepository>
    let mockCategoryRepository: any
    let mockCategoryGroupService: any
    let sut: AuthService

    beforeEach(() => {
        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockCardRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockCategoryRepository = { create: vi.fn() }
        mockCategoryGroupService = { ensureDefaultGroups: vi.fn().mockResolvedValue([]) }
        sut = new AuthService(mockUserRepository, mockCardRepository, mockCategoryRepository, mockCategoryGroupService)

        vi.clearAllMocks()
    })

    describe('register', () => {
        it('should throw AppError if email already exists', async () => {
            mockUserRepository.findByEmail.mockResolvedValueOnce(mockUser)

            await expect(sut.register('test@example.com', 'password')).rejects.toThrow(new AppError('E-mail já cadastrado', 409))
        })

        it('should create user and return auth response', async () => {
            mockUserRepository.findByEmail.mockResolvedValueOnce(null)
            vi.mocked(bcrypt.hash).mockResolvedValueOnce('hashed-password' as never)
            mockUserRepository.create.mockResolvedValueOnce(mockUser)
            vi.mocked(jwt.sign).mockReturnValueOnce('mocked-token' as never)

            const response = await sut.register('test@example.com', 'password', 'Test User')

            expect(mockUserRepository.create).toHaveBeenCalledWith({
                email: 'test@example.com',
                passwordHash: 'hashed-password',
                name: 'Test User',
                termsVersion: TERMS_VERSION,
                termsAcceptedAt: expect.any(Date),
            })
            expect(mockCardRepository.create).toHaveBeenCalledWith(expect.objectContaining({
                userId: 'user-id',
                name: 'Dinheiro',
                hasCredit: false,
                hasDebit: true,
            }))
            // Categorias padrão, já distribuídas nos grupos do plano.
            const created = mockCategoryRepository.create.mock.calls.map((c: any) => c[0])
            expect(created.map((c: any) => c.name)).toEqual(expect.arrayContaining(['Moradia', 'Mercado', 'Lazer', 'Investimento', 'Salário']))
            expect(created.every((c: any) => c.userId === 'user-id')).toBe(true)
            expect(created.filter((c: any) => c.name === 'Transferência').every((c: any) => c.excludedFromTotals)).toBe(true)
            expect(mockCategoryGroupService.ensureDefaultGroups).toHaveBeenCalledWith('user-id')
            expect(response.token).toBe('mocked-token')
            expect(response.user).toEqual({ id: 'user-id', email: 'test@example.com', name: 'Test User', termsVersion: '2026-11-29' })
        })
    })

    describe('login', () => {
        it('should throw AppError if user is not found', async () => {
            mockUserRepository.findByEmail.mockResolvedValueOnce(null)

            await expect(sut.login('test@example.com', 'password')).rejects.toThrow(new AppError('Credenciais inválidas', 401))
        })

        it('should throw AppError if password does not match', async () => {
            mockUserRepository.findByEmail.mockResolvedValueOnce(mockUser)
            vi.mocked(bcrypt.compare).mockResolvedValueOnce(false as never)

            await expect(sut.login('test@example.com', 'wrong-password')).rejects.toThrow(new AppError('Credenciais inválidas', 401))
            expect(bcrypt.compare).toHaveBeenCalledWith('wrong-password', 'hashed-password')
        })

        it('should return auth response on successful login', async () => {
            mockUserRepository.findByEmail.mockResolvedValueOnce(mockUser)
            vi.mocked(bcrypt.compare).mockResolvedValueOnce(true as never)
            vi.mocked(jwt.sign).mockReturnValueOnce('mocked-token' as never)

            const response = await sut.login('test@example.com', 'password')

            expect(response.token).toBe('mocked-token')
            expect(response.user.id).toBe('user-id')
            // A versão da sessão vai no token: subir ela derruba este token.
            expect(jwt.sign).toHaveBeenCalledWith({ sub: 'user-id', tv: 3 }, expect.any(String), expect.anything())
        })
    })

    describe('validateToken', () => {
        it('should throw AppError if token is invalid or expired', () => {
            vi.mocked(jwt.verify).mockImplementationOnce(() => { throw new Error('jwt expired') })

            expect(() => sut.validateToken('invalid-token')).toThrow(new AppError('Token inválido ou expirado', 401))
        })

        it('should return userId on successful validation', () => {
            vi.mocked(jwt.verify).mockReturnValueOnce({ sub: 'user-id' } as never)

            const response = sut.validateToken('valid-token')

            expect(response.userId).toBe('user-id')
            expect(response.tokenVersion).toBe(0)
            expect(jwt.verify).toHaveBeenCalledWith('valid-token', expect.any(String))
        })

        it('lê a versão da sessão do token', () => {
            vi.mocked(jwt.verify).mockReturnValueOnce({ sub: 'user-id', tv: 2 } as never)

            expect(sut.validateToken('valid-token')).toEqual({ userId: 'user-id', tokenVersion: 2 })
        })
    })

    describe('revokeSessions', () => {
        it('sobe a versão da sessão', async () => {
            await sut.revokeSessions('user-id')

            expect(mockUserRepository.update).toHaveBeenCalledWith('user-id', { tokenVersion: { increment: 1 } })
        })
    })
})
