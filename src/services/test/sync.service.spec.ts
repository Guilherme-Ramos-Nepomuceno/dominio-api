import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SyncService } from '../sync.service'
import { AppError } from '../../errors/AppError'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        $transaction: vi.fn(),
    }
}))

describe('SyncService', () => {
    let sut: SyncService

    beforeEach(() => {
        sut = new SyncService()
        vi.clearAllMocks()
    })

    describe('bulkSync', () => {
        it('should throw AppError if mutations is empty or not an array', async () => {
            await expect(sut.bulkSync('user-id', [])).rejects.toThrow(new AppError('Lista de mutações vazia', 400))
            await expect(sut.bulkSync('user-id', null as any)).rejects.toThrow(new AppError('Lista de mutações vazia', 400))
        })

        it('should process create, update and delete mutations within a transaction', async () => {
            const mockTx = {
                transaction: {
                    create: vi.fn().mockResolvedValue({ id: 'new-id' }),
                    update: vi.fn().mockResolvedValue({ id: 'updated-id' }),
                    delete: vi.fn().mockResolvedValue({}),
                },
                card: 'dummy' // Just to make it skip undefined check
            }

            vi.mocked(prisma.$transaction).mockImplementationOnce(async (callback) => {
                return (callback as any)(mockTx)
            })

            const mutations = [
                { entity: 'transaction' as const, action: 'create' as const, data: { amount: 100 } },
                { entity: 'transaction' as const, action: 'update' as const, id: 'tx-2', data: { amount: 200 } },
                { entity: 'transaction' as const, action: 'delete' as const, id: 'tx-3', data: {} },
                { entity: 'unknown' as const, action: 'create' as const, data: {} },
            ]

            const response = await sut.bulkSync('user-id', mutations as any)

            expect(prisma.$transaction).toHaveBeenCalled()
            expect(mockTx.transaction.create).toHaveBeenCalledWith({ data: { amount: 100, merchantKey: null, categorizedBy: null, categorizedAt: null, userId: 'user-id' } })
            expect(mockTx.transaction.update).toHaveBeenCalledWith({ where: { id: 'tx-2' }, data: { amount: 200 } })
            expect(mockTx.transaction.delete).toHaveBeenCalledWith({ where: { id: 'tx-3' } })

            expect(response.processed).toBe(4)
            expect(response.results).toEqual([
                { entity: 'transaction', action: 'create', id: 'new-id', success: true },
                { entity: 'transaction', action: 'update', id: 'updated-id', success: true },
                { entity: 'transaction', action: 'delete', id: 'tx-3', success: true },
                { entity: 'unknown', action: 'create', error: "Entidade 'unknown' não reconhecida" }
            ])
        })

        it('should capture errors for failed individual mutations without crashing all', async () => {
            const mockTx = {
                transaction: {
                    create: vi.fn().mockRejectedValue(new Error('DB Error')),
                }
            }

            vi.mocked(prisma.$transaction).mockImplementationOnce(async (callback) => {
                return (callback as any)(mockTx)
            })

            const mutations = [
                { entity: 'transaction' as const, action: 'create' as const, data: { amount: 100 } },
            ]

            const response = await sut.bulkSync('user-id', mutations)

            expect(response.results[0]).toEqual({ entity: 'transaction', action: 'create', id: undefined, error: 'DB Error' })
        })

        it('should handle invalid actions or missing IDs for valid entity', async () => {
            const mockTx = {
                transaction: { create: vi.fn(), update: vi.fn(), delete: vi.fn() }
            }
            vi.mocked(prisma.$transaction).mockImplementationOnce(async (callback) => {
                return (callback as any)(mockTx)
            })

            const mutations = [
                { entity: 'transaction' as const, action: 'invalid_action' as any, data: {} },
                { entity: 'transaction' as const, action: 'update' as const, data: {} } // Missing ID
            ]

            const response = await sut.bulkSync('user-id', mutations)

            expect(response.processed).toBe(2)
            expect(response.results[0]).toEqual({
                entity: 'transaction',
                action: 'invalid_action',
                error: 'Ação inválida ou ID ausente'
            })
            expect(response.results[1]).toEqual({
                entity: 'transaction',
                action: 'update',
                error: 'Ação inválida ou ID ausente'
            })
        })
    })
})
