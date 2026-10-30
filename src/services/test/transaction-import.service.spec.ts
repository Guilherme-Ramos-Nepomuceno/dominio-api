import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TransactionImportService } from '../transaction-import.service'
import { parseStatementFile } from '../../utils/statement-parser'

vi.mock('../../utils/statement-parser', () => ({
    parseStatementFile: vi.fn(),
}))

describe('TransactionImportService', () => {
    let mockCardRepository: any
    let mockTransactionRepository: any
    let mockTransactionService: any
    let mockCategorizationService: any
    let sut: TransactionImportService

    beforeEach(() => {
        vi.clearAllMocks()
        mockCardRepository = {
            findById: vi.fn().mockResolvedValue({ id: 'card-1', userId: 'user-id', hasCredit: false, hasDebit: true }),
        }
        mockTransactionRepository = {
            findExistingExternalIds: vi.fn().mockResolvedValue([]),
            findPendingCandidatesByCard: vi.fn().mockResolvedValue([]),
        }
        mockTransactionService = {
            create: vi.fn().mockResolvedValue({ id: 'tx-new' }),
            update: vi.fn(),
            delete: vi.fn(),
            findById: vi.fn(),
        }
        mockCategorizationService = {
            suggestMany: vi.fn(),
        }
        sut = new TransactionImportService(mockCardRepository, mockTransactionRepository, mockTransactionService, mockCategorizationService)
    })

    describe('preview', () => {
        it('usa o CategorizationService (em lote) para sugerir categoria e nome', async () => {
            vi.mocked(parseStatementFile).mockResolvedValueOnce([
                { externalId: 'e1', date: new Date('2026-10-01'), amount: 30, type: 'EXPENSE', rawDescription: 'IFD*SUBWAY' },
                { externalId: 'e2', date: new Date('2026-10-02'), amount: 12, type: 'EXPENSE', rawDescription: 'PADARIA X' },
            ] as any)
            mockCategorizationService.suggestMany.mockResolvedValueOnce([
                { suggestion: { categoryId: 'food', source: 'HISTORY', confidence: 'HIGH' }, suggestedDescription: 'Subway' },
                { suggestion: null, suggestedDescription: null },
            ])

            const rows = await sut.preview('user-id', 'card-1', undefined, Buffer.from(''))

            expect(mockCategorizationService.suggestMany).toHaveBeenCalledWith('user-id', [
                { description: 'IFD*SUBWAY', type: 'EXPENSE' },
                { description: 'PADARIA X', type: 'EXPENSE' },
            ])
            expect(rows[0]).toMatchObject({ suggestedCategoryId: 'food', suggestedDescription: 'Subway' })
            expect(rows[1]).toMatchObject({ suggestedCategoryId: null, suggestedDescription: 'PADARIA X' })
        })
    })

    describe('confirm', () => {
        const baseRow = {
            externalId: 'e1',
            date: '2026-10-01T00:00:00.000Z',
            amount: 30,
            type: 'EXPENSE' as const,
            originalDescription: 'PADARIA X',
            description: 'Padaria',
        }

        it('cria lançamento sem categoria em vez de bloquear o lote', async () => {
            const result = await sut.confirm('user-id', 'card-1', undefined, [
                baseRow,
                { ...baseRow, externalId: 'e2', categoryId: 'food' },
            ])

            expect(result.rowErrors).toEqual([])
            expect(result.createdCount).toBe(2)
            expect(mockTransactionService.create).toHaveBeenNthCalledWith(1, 'user-id', expect.objectContaining({ categoryId: null }))
            expect(mockTransactionService.create).toHaveBeenNthCalledWith(2, 'user-id', expect.objectContaining({ categoryId: 'food' }))
        })

        it('repassa a origem da categoria quando informada (uso interno da Pluggy)', async () => {
            await sut.confirm('user-id', 'card-1', undefined, [{ ...baseRow, categoryId: 'food', categorizedBy: 'PLUGGY' }])

            expect(mockTransactionService.create).toHaveBeenCalledWith('user-id', expect.objectContaining({ categorizedBy: 'PLUGGY' }))
        })
    })
})
