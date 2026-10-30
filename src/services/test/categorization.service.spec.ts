import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { CategorizationService } from '../categorization.service'
import { ITransactionRepository } from '../../types/protocols/transaction-repository.protocol'
import { ICategoryRepository } from '../../types/protocols/category-repository.protocol'

const category = (id: string, type: 'INCOME' | 'EXPENSE' = 'EXPENSE') => ({ id, type, name: id, userId: 'user-id' }) as any

describe('CategorizationService', () => {
    let mockTransactionRepository: Mocked<Pick<
        ITransactionRepository,
        'findMostRecentByOriginalDescriptions' | 'countCategoriesByMerchantKeys' | 'findMostRecentByDescriptionPrefixes' | 'findCategorizedSince' | 'countByCategoryForType'
    >>
    let mockCategoryRepository: Mocked<Pick<ICategoryRepository, 'findAll'>>
    let sut: CategorizationService

    beforeEach(() => {
        mockTransactionRepository = {
            findMostRecentByOriginalDescriptions: vi.fn().mockResolvedValue([]),
            countCategoriesByMerchantKeys: vi.fn().mockResolvedValue([]),
            findMostRecentByDescriptionPrefixes: vi.fn().mockResolvedValue([]),
            findCategorizedSince: vi.fn().mockResolvedValue([]),
            countByCategoryForType: vi.fn().mockResolvedValue([]),
        }
        mockCategoryRepository = {
            findAll: vi.fn().mockResolvedValue([category('food'), category('transport'), category('market'), category('salary', 'INCOME')]),
        }
        sut = new CategorizationService(mockTransactionRepository as any, mockCategoryRepository as any)
    })

    describe('suggestMany', () => {
        it('devolve lista vazia sem consultar nada quando não há itens', async () => {
            expect(await sut.suggestMany('user-id', [])).toEqual([])
            expect(mockTransactionRepository.findMostRecentByOriginalDescriptions).not.toHaveBeenCalled()
        })

        it('prioriza HISTORY (mesma descrição crua) com confiança alta e reaproveita o nome', async () => {
            mockTransactionRepository.findMostRecentByOriginalDescriptions.mockResolvedValueOnce([
                { originalDescription: 'IFD*SUBWAY', description: 'Subway', categoryId: 'food', type: 'EXPENSE' },
            ])
            mockTransactionRepository.countCategoriesByMerchantKeys.mockResolvedValueOnce([
                { merchantKey: 'ifood', categoryId: 'market', type: 'EXPENSE', count: 10 },
            ])

            const [result] = await sut.suggestMany('user-id', [{ description: 'IFD*SUBWAY', type: 'EXPENSE' }])

            expect(result).toEqual({
                suggestion: { categoryId: 'food', source: 'HISTORY', confidence: 'HIGH' },
                suggestedDescription: 'Subway',
            })
        })

        it('usa MERCHANT com confiança alta quando ≥80% das ocorrências estão na mesma categoria e há ≥2', async () => {
            mockTransactionRepository.countCategoriesByMerchantKeys.mockResolvedValueOnce([
                { merchantKey: 'ifood', categoryId: 'food', type: 'EXPENSE', count: 8 },
                { merchantKey: 'ifood', categoryId: 'market', type: 'EXPENSE', count: 2 },
            ])

            const [result] = await sut.suggestMany('user-id', [{ description: 'IFOOD *BURGER KING', type: 'EXPENSE' }])

            expect(result.suggestion).toEqual({ categoryId: 'food', source: 'MERCHANT', confidence: 'HIGH' })
            expect(result.suggestedDescription).toBeNull()
            expect(mockTransactionRepository.countCategoriesByMerchantKeys).toHaveBeenCalledWith('user-id', ['ifood'], expect.any(Date))
        })

        it('usa MERCHANT com confiança média quando não há maioria clara', async () => {
            mockTransactionRepository.countCategoriesByMerchantKeys.mockResolvedValueOnce([
                { merchantKey: 'ifood', categoryId: 'food', type: 'EXPENSE', count: 3 },
                { merchantKey: 'ifood', categoryId: 'market', type: 'EXPENSE', count: 2 },
            ])

            const [result] = await sut.suggestMany('user-id', [{ description: 'IFD*X' }])

            expect(result.suggestion).toEqual({ categoryId: 'food', source: 'MERCHANT', confidence: 'MEDIUM' })
        })

        it('usa MERCHANT com confiança média com uma ocorrência só', async () => {
            mockTransactionRepository.countCategoriesByMerchantKeys.mockResolvedValueOnce([
                { merchantKey: 'drogasil', categoryId: 'market', type: 'EXPENSE', count: 1 },
            ])

            const [result] = await sut.suggestMany('user-id', [{ description: 'DROGASIL 4016' }])

            expect(result.suggestion).toEqual({ categoryId: 'market', source: 'MERCHANT', confidence: 'MEDIUM' })
        })

        it('cai no prefixo do adquirente com confiança baixa quando não há histórico nem comerciante', async () => {
            mockTransactionRepository.findMostRecentByDescriptionPrefixes.mockResolvedValueOnce([{ prefix: 'AMAZONMKTPLC', categoryId: 'market' }])

            const [result] = await sut.suggestMany('user-id', [{ description: 'AMAZONMKTPLC* OSASCO' }])

            expect(result.suggestion).toEqual({ categoryId: 'market', source: 'MERCHANT', confidence: 'LOW' })
        })

        it('não sugere categoria de outro tipo nem categoria que não existe mais', async () => {
            mockTransactionRepository.findMostRecentByOriginalDescriptions.mockResolvedValueOnce([
                { originalDescription: 'ESTORNO IFOOD', description: 'Estorno', categoryId: 'food', type: 'EXPENSE' },
            ])
            mockTransactionRepository.countCategoriesByMerchantKeys.mockResolvedValueOnce([
                { merchantKey: 'estorno ifood', categoryId: 'deleted', type: 'INCOME', count: 5 },
            ])

            const [result] = await sut.suggestMany('user-id', [{ description: 'ESTORNO IFOOD', type: 'INCOME' }])

            expect(result.suggestion).toBeNull()
            // O nome continua sendo reaproveitado (independe do tipo).
            expect(result.suggestedDescription).toBe('Estorno')
        })

        it('faz um número fixo de consultas para qualquer quantidade de itens', async () => {
            const items = Array.from({ length: 50 }, (_, i) => ({ description: `LOJA ${i} SP` }))

            const results = await sut.suggestMany('user-id', items)

            expect(results).toHaveLength(50)
            expect(mockTransactionRepository.findMostRecentByOriginalDescriptions).toHaveBeenCalledTimes(1)
            expect(mockTransactionRepository.countCategoriesByMerchantKeys).toHaveBeenCalledTimes(1)
            expect(mockTransactionRepository.findMostRecentByDescriptionPrefixes).toHaveBeenCalledTimes(1)
            expect(mockCategoryRepository.findAll).toHaveBeenCalledTimes(1)
        })
    })

    describe('suggest', () => {
        it('devolve null para descrição vazia sem consultar', async () => {
            expect(await sut.suggest('user-id', '   ')).toBeNull()
            expect(mockCategoryRepository.findAll).not.toHaveBeenCalled()
        })

        it('devolve só a sugestão de um item', async () => {
            mockTransactionRepository.countCategoriesByMerchantKeys.mockResolvedValueOnce([
                { merchantKey: 'uber', categoryId: 'transport', type: 'EXPENSE', count: 4 },
            ])

            expect(await sut.suggest('user-id', 'UBER *TRIP', 'EXPENSE')).toEqual({ categoryId: 'transport', source: 'MERCHANT', confidence: 'HIGH' })
        })
    })

    describe('frequentCategories', () => {
        // Terça, 2026-10-27 12:30 em São Paulo (15:30 UTC) — faixa "tarde".
        const now = new Date('2026-10-27T15:30:00Z')

        it('prioriza o mesmo dia da semana e faixa de horário, completando com o geral', async () => {
            mockTransactionRepository.findCategorizedSince.mockResolvedValueOnce([
                // terças à tarde
                { categoryId: 'food', createdAt: new Date('2026-10-20T15:00:00Z') },
                { categoryId: 'food', createdAt: new Date('2026-10-13T16:00:00Z') },
                // outros dias/horários, mais numerosos
                { categoryId: 'market', createdAt: new Date('2026-10-18T12:00:00Z') },
                { categoryId: 'market', createdAt: new Date('2026-10-17T12:00:00Z') },
                { categoryId: 'market', createdAt: new Date('2026-10-16T12:00:00Z') },
                { categoryId: 'transport', createdAt: new Date('2026-10-15T23:00:00Z') },
            ])

            const result = await sut.frequentCategories('user-id', 'EXPENSE', now)

            expect(result).toEqual(['food', 'market', 'transport'])
            expect(mockTransactionRepository.countByCategoryForType).not.toHaveBeenCalled()
        })

        it('usa o histórico geral quando não há uso recente suficiente e ignora categoria de outro tipo', async () => {
            mockTransactionRepository.findCategorizedSince.mockResolvedValueOnce([])
            mockTransactionRepository.countByCategoryForType.mockResolvedValueOnce([
                { categoryId: 'salary', count: 9 },
                { categoryId: 'market', count: 5 },
            ])

            const result = await sut.frequentCategories('user-id', 'EXPENSE', now)

            expect(result).toEqual(['market'])
        })
    })
})
