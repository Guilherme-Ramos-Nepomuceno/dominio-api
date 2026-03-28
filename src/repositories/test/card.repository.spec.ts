import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CardRepository } from '../card.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        card: {
            create: vi.fn(),
            findMany: vi.fn(),
            findUnique: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }
    }
}))

describe('CardRepository', () => {
    let sut: CardRepository

    beforeEach(() => {
        sut = new CardRepository()
        vi.clearAllMocks()
    })

    describe('create', () => {
        it('should call prisma.card.create with correct data', async () => {
            const data = { name: 'Nubank', userId: 'user-id', bankName: 'Nubank', lastDigits: '1234', type: 'CREDIT' as const, color: 'purple' }
            const mockCard = { id: 'card-1', ...data }

            vi.mocked(prisma.card.create).mockResolvedValueOnce(mockCard as any)

            const result = await sut.create(data)

            expect(prisma.card.create).toHaveBeenCalledWith({ data })
            expect(result).toEqual(mockCard)
        })
    })

    describe('findAll', () => {
        it('should call prisma.card.findMany with correct parameters', async () => {
            const mockCards = [{ id: 'card-1' }]

            vi.mocked(prisma.card.findMany).mockResolvedValueOnce(mockCards as any)

            const result = await sut.findAll('user-id')

            expect(prisma.card.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                include: { savings: true },
                orderBy: { createdAt: 'desc' },
            })
            expect(result).toEqual(mockCards)
        })
    })

    describe('findById', () => {
        it('should call prisma.card.findUnique with correct id', async () => {
            const mockCard = { id: 'card-1' }

            vi.mocked(prisma.card.findUnique).mockResolvedValueOnce(mockCard as any)

            const result = await sut.findById('card-1')

            expect(prisma.card.findUnique).toHaveBeenCalledWith({
                where: { id: 'card-1' },
                include: { savings: true },
            })
            expect(result).toEqual(mockCard)
        })
    })

    describe('update', () => {
        it('should call prisma.card.update with correct data', async () => {
            const data = { name: 'Updated Card' }
            const mockCard = { id: 'card-1', name: 'Updated Card' }

            vi.mocked(prisma.card.update).mockResolvedValueOnce(mockCard as any)

            const result = await sut.update('card-1', data)

            expect(prisma.card.update).toHaveBeenCalledWith({ where: { id: 'card-1' }, data })
            expect(result).toEqual(mockCard)
        })
    })

    describe('delete', () => {
        it('should call prisma.card.delete with correct id', async () => {
            const mockCard = { id: 'card-1' }

            vi.mocked(prisma.card.delete).mockResolvedValueOnce(mockCard as any)

            const result = await sut.delete('card-1')

            expect(prisma.card.delete).toHaveBeenCalledWith({ where: { id: 'card-1' } })
            expect(result).toEqual(mockCard)
        })
    })
})
