import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetInboxController, GetInboxCountController, CategorizeTransactionsController } from '../inbox.controller'
import { SuggestCategoryController } from '../categorization.controller'
import { ValidationException } from '../../types/validation-exception'
import { AppError } from '../../errors/AppError'

describe('Inbox controllers', () => {
    let mockInboxService: any
    let mockFamilyAccess: any

    beforeEach(() => {
        mockInboxService = {
            getInbox: vi.fn().mockResolvedValue({ total: 0, groups: [] }),
            countInbox: vi.fn().mockResolvedValue(3),
            categorize: vi.fn().mockResolvedValue({ updated: 2 }),
        }
        mockFamilyAccess = { assertCanWrite: vi.fn().mockResolvedValue(undefined) }
    })

    it('GET /transactions/inbox devolve a caixa da conta ativa', async () => {
        const response = await new GetInboxController(mockInboxService).handle({ userId: 'couple-1' })

        expect(response).toEqual({ statusCode: 200, body: { total: 0, groups: [] } })
        expect(mockInboxService.getInbox).toHaveBeenCalledWith('couple-1')
    })

    it('GET /transactions/inbox/count devolve { count }', async () => {
        const response = await new GetInboxCountController(mockInboxService).handle({ userId: 'user-id' })

        expect(response).toEqual({ statusCode: 200, body: { count: 3 } })
    })

    describe('POST /transactions/categorize', () => {
        it('valida o body', async () => {
            const sut = new CategorizeTransactionsController(mockInboxService, mockFamilyAccess)

            await expect(sut.handle({ userId: 'u', body: { transactionIds: [], categoryId: 'c' } })).rejects.toThrow(ValidationException)
            await expect(sut.handle({ userId: 'u', body: { transactionIds: Array(501).fill('x'), categoryId: 'c' } })).rejects.toThrow(ValidationException)
            await expect(sut.handle({ userId: 'u', body: { transactionIds: ['t1'] } })).rejects.toThrow(ValidationException)
        })

        it('exige escrita do usuário logado na conta ativa antes de categorizar', async () => {
            const sut = new CategorizeTransactionsController(mockInboxService, mockFamilyAccess)

            const response = await sut.handle({ userId: 'couple-1', baseUserId: 'user-1', body: { transactionIds: ['t1', 't2'], categoryId: 'cat-1' } })

            expect(mockFamilyAccess.assertCanWrite).toHaveBeenCalledWith('user-1', 'couple-1')
            expect(mockInboxService.categorize).toHaveBeenCalledWith('couple-1', ['t1', 't2'], 'cat-1')
            expect(response).toEqual({ statusCode: 200, body: { updated: 2 } })
        })

        it('devolve 403 quando não pode escrever', async () => {
            mockFamilyAccess.assertCanWrite.mockRejectedValueOnce(new AppError('Acesso negado', 403))
            const sut = new CategorizeTransactionsController(mockInboxService, mockFamilyAccess)

            const response = await sut.handle({ userId: 'partner', baseUserId: 'user-1', body: { transactionIds: ['t1'], categoryId: 'cat-1' } })

            expect(response.statusCode).toBe(403)
            expect(mockInboxService.categorize).not.toHaveBeenCalled()
        })
    })
})

describe('SuggestCategoryController', () => {
    it('devolve sugestão e categorias frequentes, com tipo EXPENSE por padrão', async () => {
        const mockCategorizationService: any = {
            suggest: vi.fn().mockResolvedValue({ categoryId: 'food', source: 'MERCHANT', confidence: 'HIGH' }),
            frequentCategories: vi.fn().mockResolvedValue(['food', 'market']),
        }
        const sut = new SuggestCategoryController(mockCategorizationService)

        const response = await sut.handle({ userId: 'user-id', query: { description: 'IFD*X' } })

        expect(mockCategorizationService.suggest).toHaveBeenCalledWith('user-id', 'IFD*X', 'EXPENSE')
        expect(mockCategorizationService.frequentCategories).toHaveBeenCalledWith('user-id', 'EXPENSE')
        expect(response).toEqual({
            statusCode: 200,
            body: { suggestion: { categoryId: 'food', source: 'MERCHANT', confidence: 'HIGH' }, frequent: ['food', 'market'] },
        })
    })

    it('recusa tipo inválido', async () => {
        const sut = new SuggestCategoryController({} as any)
        await expect(sut.handle({ userId: 'user-id', query: { type: 'X' } })).rejects.toThrow(ValidationException)
    })
})
