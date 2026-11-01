import { describe, it, expect, vi } from 'vitest'
import { PluggyService } from '../pluggy.service'

describe('PluggyService.confirmPending — origem da sugestão e mapa da Pluggy', () => {
    const mapping = { cardId: 'card-1', paymentMethod: 'DEBIT', itemId: 'item-1' }
    const row = (id: string, overrides: any) => ({
        id,
        externalId: `ext-${id}`,
        date: new Date('2026-10-10'),
        amount: 10,
        type: 'EXPENSE',
        originalDescription: 'PADARIA',
        description: 'Padaria',
        categoryId: null,
        suggestedCategoryId: null,
        suggestionSource: null,
        pluggyCategory: null,
        include: true,
        invoicePaymentDecision: null,
        duplicateDecision: null,
        accountMapping: mapping,
        ...overrides,
    })

    it('categoria aceita grava a fonte da sugestão; confirmadas com categoria ensinam o mapa da Pluggy', async () => {
        const pluggyRepository: any = {
            findPendingByIds: vi.fn().mockResolvedValue([
                row('a', { categoryId: 'mercado', suggestedCategoryId: 'mercado', suggestionSource: 'RULE', pluggyCategory: 'Groceries' }),
                row('b', { categoryId: 'lazer', suggestedCategoryId: 'mercado', suggestionSource: 'PLUGGY', pluggyCategory: 'Entertainment' }),
                row('c', { categoryId: 'mercado', suggestedCategoryId: 'mercado', suggestionSource: null }),
                row('d', { categoryId: null, pluggyCategory: 'Shopping' }),
            ]),
            deletePendingByIds: vi.fn(),
        }
        const transactionImportService: any = {
            confirm: vi.fn().mockResolvedValue({ createdCount: 4, settledCount: 0, skippedCount: 0, createdExternalIds: [], rowErrors: [] }),
        }
        const categorizationService: any = { learnPluggyCategory: vi.fn() }
        const sut = new PluggyService(pluggyRepository, {} as any, {} as any, transactionImportService, {} as any, {} as any, {} as any, {} as any, categorizationService, {} as any)

        await sut.confirmPending('user-1', ['a', 'b', 'c', 'd'])

        const rows = transactionImportService.confirm.mock.calls[0][3]
        expect(rows.map((r: any) => [r.externalId, r.categorizedBy])).toEqual([
            ['ext-a', 'RULE'],
            ['ext-b', 'MANUAL'],
            ['ext-c', 'PLUGGY'],
            ['ext-d', undefined],
        ])
        expect(categorizationService.learnPluggyCategory.mock.calls).toEqual([
            ['user-1', 'Groceries', 'mercado'],
            ['user-1', 'Entertainment', 'lazer'],
        ])
    })

    it('lote com erro não ensina o mapa', async () => {
        const pluggyRepository: any = {
            findPendingByIds: vi.fn().mockResolvedValue([row('a', { categoryId: 'mercado', pluggyCategory: 'Groceries' })]),
            deletePendingByIds: vi.fn(),
        }
        const transactionImportService: any = {
            confirm: vi.fn().mockResolvedValue({ createdCount: 0, settledCount: 0, skippedCount: 0, createdExternalIds: [], rowErrors: [{ externalId: 'ext-a', message: 'x' }] }),
        }
        const categorizationService: any = { learnPluggyCategory: vi.fn() }
        const sut = new PluggyService(pluggyRepository, {} as any, {} as any, transactionImportService, {} as any, {} as any, {} as any, {} as any, categorizationService, {} as any)

        await sut.confirmPending('user-1', ['a'])
        expect(categorizationService.learnPluggyCategory).not.toHaveBeenCalled()
    })
})
