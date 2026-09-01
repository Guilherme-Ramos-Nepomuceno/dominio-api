import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { GetFamilyMemberTransactionsController, GetFamilyMemberCardsController } from '../family-data.controller'
import { IFamilyAccessUseCase } from '../../types/usecases/family-access.usecase'
import { ITransactionUseCase } from '../../types/usecases/transaction.usecase'
import { ICardUseCase } from '../../types/usecases/card.usecase'
import { AppError } from '../../errors/AppError'

describe('Family data controllers (read-only partner view)', () => {
    let mockFamilyAccess: Mocked<IFamilyAccessUseCase>

    beforeEach(() => {
        mockFamilyAccess = {
            canRead: vi.fn(),
            canWrite: vi.fn(),
            assertCanRead: vi.fn(),
            assertCanWrite: vi.fn(),
        }
    })

    describe('GetFamilyMemberTransactionsController', () => {
        it('returns 403 when the requester has no read access to the member', async () => {
            const mockTransactionService = { findAll: vi.fn() } as unknown as Mocked<ITransactionUseCase>
            mockFamilyAccess.assertCanRead.mockRejectedValueOnce(new AppError('Acesso negado', 403))

            const sut = new GetFamilyMemberTransactionsController(mockFamilyAccess, mockTransactionService)
            const response = await sut.handle({ userId: 'user-1', params: { userId: 'user-2' } })

            expect(response.statusCode).toBe(403)
            expect(mockTransactionService.findAll).not.toHaveBeenCalled()
        })

        it("returns the partner's transactions when access is allowed", async () => {
            const mockTransactionService = { findAll: vi.fn().mockResolvedValueOnce([{ id: 'tx-1' }]) } as unknown as Mocked<ITransactionUseCase>
            mockFamilyAccess.assertCanRead.mockResolvedValueOnce(undefined)

            const sut = new GetFamilyMemberTransactionsController(mockFamilyAccess, mockTransactionService)
            const response = await sut.handle({ userId: 'user-1', params: { userId: 'user-2' }, query: { month: '2026-08' } })

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.findAll).toHaveBeenCalledWith(
                'user-2',
                expect.objectContaining({ month: '2026-08' })
            )
        })
    })

    describe('GetFamilyMemberCardsController', () => {
        it('returns 403 when access is denied', async () => {
            const mockCardService = { findAll: vi.fn() } as unknown as Mocked<ICardUseCase>
            mockFamilyAccess.assertCanRead.mockRejectedValueOnce(new AppError('Acesso negado', 403))

            const sut = new GetFamilyMemberCardsController(mockFamilyAccess, mockCardService)
            const response = await sut.handle({ userId: 'user-1', params: { userId: 'user-2' } })

            expect(response.statusCode).toBe(403)
        })
    })
})
