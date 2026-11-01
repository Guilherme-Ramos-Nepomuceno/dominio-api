import { describe, it, expect, vi, beforeEach } from 'vitest'
import { InboxService } from '../inbox.service'
import { AppError } from '../../errors/AppError'

const tx = (id: string, overrides: Record<string, any> = {}) => ({
    id,
    description: `Desc ${id}`,
    originalDescription: null,
    merchantKey: null,
    amount: 10,
    date: new Date('2026-10-10T12:00:00Z'),
    type: 'EXPENSE' as const,
    cardId: null,
    paymentMethod: null,
    ...overrides,
})

describe('InboxService', () => {
    let mockTransactionRepository: any
    let mockCategoryRepository: any
    let mockCategorizationService: any
    let sut: InboxService

    beforeEach(() => {
        mockTransactionRepository = {
            findUncategorized: vi.fn().mockResolvedValue([]),
            countUncategorized: vi.fn().mockResolvedValue(0),
            findOwnershipByIds: vi.fn(),
            setCategoryForUser: vi.fn(),
        }
        mockCategoryRepository = { findById: vi.fn() }
        mockCategorizationService = {
            suggestMany: vi.fn(async (_userId: string, items: any[]) => items.map(() => ({ suggestion: null, suggestedDescription: null }))),
        }
        sut = new InboxService(mockTransactionRepository, mockCategoryRepository, mockCategorizationService)
    })

    describe('getInbox', () => {
        it('devolve vazio sem pedir sugestão quando não há nada sem categoria', async () => {
            const result = await sut.getInbox('user-id')

            expect(result).toEqual({ total: 0, groups: [] })
            expect(mockCategorizationService.suggestMany).not.toHaveBeenCalled()
        })

        it('agrupa por comerciante, maior grupo primeiro, com rótulo do mais recente e sugestão por grupo', async () => {
            mockTransactionRepository.findUncategorized.mockResolvedValueOnce([
                tx('a', { merchantKey: 'ifood', description: 'iFood Burger', originalDescription: 'IFD*BURGER', amount: 30.1, date: new Date('2026-10-12') }),
                tx('b', { merchantKey: 'drogasil', description: 'Drogasil', amount: 50 }),
                tx('c', { merchantKey: 'ifood', description: 'iFood Subway', amount: 20.2, date: new Date('2026-10-11'), cardId: 'card-1', paymentMethod: 'CREDIT' }),
                tx('d', { merchantKey: null, description: 'Sem chave 1' }),
                tx('e', { merchantKey: null, description: 'Sem chave 2' }),
            ])
            mockTransactionRepository.countUncategorized.mockResolvedValueOnce(5)
            mockCategorizationService.suggestMany.mockImplementationOnce(async (_u: string, items: any[]) =>
                items.map((item) => ({
                    suggestion: item.description === 'IFD*BURGER' ? { categoryId: 'food', source: 'MERCHANT', confidence: 'HIGH' } : null,
                    suggestedDescription: null,
                })),
            )

            const result = await sut.getInbox('user-id')

            expect(result.total).toBe(5)
            expect(result.groups).toHaveLength(4)
            expect(result.groups[0]).toEqual({
                merchantKey: 'ifood',
                label: 'iFood Burger',
                count: 2,
                totalAmount: 50.3,
                suggestion: { categoryId: 'food', source: 'MERCHANT', confidence: 'HIGH' },
                transactions: [
                    { id: 'a', description: 'iFood Burger', amount: 30.1, date: new Date('2026-10-12').toISOString(), type: 'EXPENSE', cardId: null, paymentMethod: null },
                    { id: 'c', description: 'iFood Subway', amount: 20.2, date: new Date('2026-10-11').toISOString(), type: 'EXPENSE', cardId: 'card-1', paymentMethod: 'CREDIT' },
                ],
            })
            // Sem merchantKey: cada um no seu grupo.
            expect(result.groups.filter((g) => g.merchantKey === null)).toHaveLength(2)
            // Uma chamada de sugestão só, com um item por grupo (descrição original quando existe).
            expect(mockCategorizationService.suggestMany).toHaveBeenCalledTimes(1)
            expect(mockCategorizationService.suggestMany.mock.calls[0][1]).toHaveLength(4)
            expect(mockCategorizationService.suggestMany.mock.calls[0][1][0]).toEqual({ description: 'IFD*BURGER', type: 'EXPENSE' })
        })

        it('separa receita e despesa do mesmo comerciante', async () => {
            mockTransactionRepository.findUncategorized.mockResolvedValueOnce([
                tx('a', { merchantKey: 'ifood' }),
                tx('b', { merchantKey: 'ifood', type: 'INCOME' }),
            ])
            mockTransactionRepository.countUncategorized.mockResolvedValueOnce(2)

            const result = await sut.getInbox('user-id')

            expect(result.groups).toHaveLength(2)
            expect(result.groups.map((g) => g.transactions[0].type).sort()).toEqual(['EXPENSE', 'INCOME'])
        })
    })

    it('countInbox devolve a contagem do repositório', async () => {
        mockTransactionRepository.countUncategorized.mockResolvedValueOnce(7)
        expect(await sut.countInbox('user-id')).toBe(7)
    })

    describe('categorize', () => {
        beforeEach(() => {
            mockCategoryRepository.findById.mockResolvedValue({ id: 'cat-1', userId: 'user-id', type: 'EXPENSE' })
        })

        it('categoriza todas como MANUAL quando tudo pertence à conta', async () => {
            mockTransactionRepository.findOwnershipByIds.mockResolvedValueOnce([
                { id: 't1', userId: 'user-id', type: 'EXPENSE' },
                { id: 't2', userId: 'user-id', type: 'EXPENSE' },
            ])
            mockTransactionRepository.setCategoryForUser.mockResolvedValueOnce({ count: 2 })

            const result = await sut.categorize('user-id', ['t1', 't2', 't1'], 'cat-1')

            expect(result).toEqual({ updated: 2, ruleSuggestion: null })
            expect(mockTransactionRepository.setCategoryForUser).toHaveBeenCalledWith('user-id', ['t1', 't2'], 'cat-1', 'MANUAL')
        })

        it('sugere regra quando o comerciante já tem 2 classificações manuais iguais', async () => {
            mockTransactionRepository.findOwnershipByIds.mockResolvedValueOnce([
                { id: 't1', userId: 'user-id', type: 'EXPENSE', merchantKey: null, description: 'Sem chave' },
                { id: 't2', userId: 'user-id', type: 'EXPENSE', merchantKey: 'padaria x', description: 'Padaria X' },
            ])
            mockTransactionRepository.setCategoryForUser.mockResolvedValueOnce({ count: 2 })
            mockCategorizationService.ruleSuggestionFor = vi.fn().mockResolvedValue({ merchantKey: 'padaria x', categoryId: 'cat-1', label: 'Padaria X' })

            const result = await sut.categorize('user-id', ['t1', 't2'], 'cat-1')

            expect(mockCategorizationService.ruleSuggestionFor).toHaveBeenCalledWith('user-id', 'padaria x', 'cat-1', 'Padaria X')
            expect(result.ruleSuggestion).toEqual({ merchantKey: 'padaria x', categoryId: 'cat-1', label: 'Padaria X' })
        })

        it('recusa categoria de outra conta', async () => {
            mockCategoryRepository.findById.mockResolvedValueOnce({ id: 'cat-1', userId: 'other', type: 'EXPENSE' })

            await expect(sut.categorize('user-id', ['t1'], 'cat-1')).rejects.toThrow(new AppError('Categoria não encontrada', 404))
            expect(mockTransactionRepository.setCategoryForUser).not.toHaveBeenCalled()
        })

        it('recusa o lote inteiro se alguma transação não for da conta ou não existir', async () => {
            mockTransactionRepository.findOwnershipByIds.mockResolvedValueOnce([
                { id: 't1', userId: 'user-id', type: 'EXPENSE' },
                { id: 't2', userId: 'partner', type: 'EXPENSE' },
            ])
            await expect(sut.categorize('user-id', ['t1', 't2'], 'cat-1')).rejects.toThrow(new AppError('Transação não encontrada', 404))

            mockTransactionRepository.findOwnershipByIds.mockResolvedValueOnce([{ id: 't1', userId: 'user-id', type: 'EXPENSE' }])
            await expect(sut.categorize('user-id', ['t1', 'missing'], 'cat-1')).rejects.toThrow(new AppError('Transação não encontrada', 404))

            expect(mockTransactionRepository.setCategoryForUser).not.toHaveBeenCalled()
        })

        it('recusa categoria de tipo diferente do lançamento', async () => {
            mockTransactionRepository.findOwnershipByIds.mockResolvedValueOnce([{ id: 't1', userId: 'user-id', type: 'INCOME' }])

            await expect(sut.categorize('user-id', ['t1'], 'cat-1')).rejects.toMatchObject({ statusCode: 400 })
        })
    })
})
