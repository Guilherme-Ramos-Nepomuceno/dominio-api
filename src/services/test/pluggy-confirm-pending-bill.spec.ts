import { describe, it, expect, vi } from 'vitest'
import { PluggyService } from '../pluggy.service'

vi.mock('pluggy-sdk', () => ({ PluggyClient: vi.fn() }))
vi.mock('../../config/crypto', () => ({ encrypt: (v: string) => v, decrypt: (v: string) => v }))

// "Sim" na revisão do banco quando a linha casou com uma transação existente:
// se for uma conta das pendências, dá baixa nela; se for transferência já
// lançada, só vincula; se já foi resolvida, entra como lançamento novo.
describe('PluggyService.confirmPending — linha que já existe no app', () => {
    const mapping = { cardId: 'card-hab', paymentMethod: 'DEBIT', itemId: 'item-1' }
    const row = (overrides: any = {}) => ({
        id: 'row-1',
        externalId: 'ext-prev',
        date: new Date(2026, 10, 9, 12),
        amount: 150,
        type: 'EXPENSE',
        originalDescription: 'PREV CAIXA',
        description: 'PREV CAIXA',
        categoryId: 'cat-seguro',
        suggestedCategoryId: null,
        suggestionSource: null,
        pluggyCategory: null,
        include: true,
        invoicePaymentDecision: null,
        matchedManualTransactionId: 'bill-1',
        duplicateDecision: 'YES',
        accountMapping: mapping,
        ...overrides,
    })

    function build(existing: any, rows = [row()]) {
        const pluggyRepository: any = { findPendingByIds: vi.fn().mockResolvedValue(rows), deletePendingByIds: vi.fn() }
        const transactionRepository: any = { findById: vi.fn().mockResolvedValue(existing), update: vi.fn().mockResolvedValue({}) }
        const transactionImportService: any = {
            confirm: vi.fn().mockResolvedValue({ createdCount: 1, settledCount: 0, skippedCount: 0, createdExternalIds: ['ext-prev'], rowErrors: [] }),
        }
        const sut = new PluggyService(
            pluggyRepository, {} as any, transactionRepository, transactionImportService, {} as any,
            {} as any, {} as any, {} as any, { learnPluggyCategory: vi.fn() } as any, {} as any,
        )
        return { sut, pluggyRepository, transactionRepository, transactionImportService }
    }

    it('pendência: dá baixa com data, valor e conta do banco, sem criar gasto novo', async () => {
        const { sut, transactionRepository, transactionImportService } = build({
            id: 'bill-1', userId: 'user-1', status: 'PENDING', externalId: null, categoryId: null,
        })

        const result = await sut.confirmPending('user-1', ['row-1'])

        expect(transactionRepository.update).toHaveBeenCalledWith('bill-1', expect.objectContaining({
            status: 'PAID',
            amount: 150,
            date: new Date(2026, 10, 9, 12),
            cardId: 'card-hab',
            externalId: 'ext-prev',
            originalDescription: 'PREV CAIXA',
            categoryId: 'cat-seguro',
        }))
        expect(transactionImportService.confirm).not.toHaveBeenCalled()
        expect(result.settledCount).toBe(1)
    })

    it('pendência com categoria mantém a categoria dela', async () => {
        const { sut, transactionRepository } = build({ id: 'bill-1', userId: 'user-1', status: 'PENDING', externalId: null, categoryId: 'cat-moradia' })
        await sut.confirmPending('user-1', ['row-1'])
        expect(transactionRepository.update.mock.calls[0][1]).not.toHaveProperty('categoryId')
    })

    it('transferência já lançada (paga): só vincula o externalId', async () => {
        const { sut, transactionRepository } = build({ id: 'bill-1', userId: 'user-1', status: 'PAID', externalId: null, categoryId: 'cat-transf' })
        const result = await sut.confirmPending('user-1', ['row-1'])
        expect(transactionRepository.update).toHaveBeenCalledWith('bill-1', { externalId: 'ext-prev' })
        expect(result.linkedCount).toBe(1)
    })

    it('pendência que já foi paga com outro lançamento: entra como lançamento novo', async () => {
        const { sut, transactionRepository, transactionImportService } = build({ id: 'bill-1', userId: 'user-1', status: 'PAID', externalId: 'ext-outro', categoryId: null })
        await sut.confirmPending('user-1', ['row-1'])
        expect(transactionRepository.update).not.toHaveBeenCalled()
        expect(transactionImportService.confirm).toHaveBeenCalledWith('user-1', 'card-hab', 'DEBIT', [expect.objectContaining({ externalId: 'ext-prev' })])
    })
})
