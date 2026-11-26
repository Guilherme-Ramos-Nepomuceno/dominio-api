import { describe, it, expect, vi, beforeEach } from 'vitest'
import { UserRepository } from '../user.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        user: {
            create: vi.fn(),
            findUnique: vi.fn(),
            findFirst: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }
    }
}))

describe('UserRepository', () => {
    let sut: UserRepository

    beforeEach(() => {
        sut = new UserRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.user.create with correct data', async () => {
            const data = { name: 'Test User', email: 'test@example.com', passwordHash: 'hash' }
            const mockUser = { id: 'user-1', ...data }

            vi.mocked(prisma.user.create).mockResolvedValueOnce(mockUser as any)

            const result = await sut.create(data)

            expect(prisma.user.create).toHaveBeenCalledWith({ data })
            expect(result).toEqual(mockUser)
        })
    })

    describe('findByEmail', () => {
        it('busca o e-mail sem diferenciar maiúsculas', async () => {
            const mockUser = { id: 'user-1', email: 'test@example.com' }

            vi.mocked(prisma.user.findFirst).mockResolvedValueOnce(mockUser as any)

            const result = await sut.findByEmail('Test@Example.com ')

            expect(prisma.user.findFirst).toHaveBeenCalledWith({ where: { email: { equals: 'Test@Example.com', mode: 'insensitive' } } })
            expect(result).toEqual(mockUser)
        })
    })

    describe('findById', () => {
        it('should call prisma.user.findUnique with correct id', async () => {
            const mockUser = { id: 'user-1', email: 'test@example.com' }

            vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(mockUser as any)

            const result = await sut.findById('user-1')

            expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 'user-1' } })
            expect(result).toEqual(mockUser)
        })
    })

    describe('update', () => {
        it('should call prisma.user.update with correct data', async () => {
            const data = { name: 'Updated Name' }
            const mockUser = { id: 'user-1', name: 'Updated Name' }

            vi.mocked(prisma.user.update).mockResolvedValueOnce(mockUser as any)

            const result = await sut.update('user-1', data)

            expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data })
            expect(result).toEqual(mockUser)
        })
    })

    describe('delete', () => {
        it('should call prisma.user.delete with correct id', async () => {
            const mockUser = { id: 'user-1' }

            vi.mocked(prisma.user.delete).mockResolvedValueOnce(mockUser as any)

            const result = await sut.delete('user-1')

            expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'user-1' } })
            expect(result).toEqual(mockUser)
        })
    })
})
