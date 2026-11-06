import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluggyService } from '../pluggy.service'

vi.mock('pluggy-sdk', () => ({ PluggyClient: vi.fn() }))
vi.mock('../../config/crypto', () => ({ encrypt: (v: string) => v, decrypt: (v: string) => v }))

function pendingRow(id: string, matchedManualTransactionId: string | null = null) {
    return {
        id,
        externalId: `ext-${id}`,
        date: new Date('2026-11-05T12:00:00Z'),
        amount: 10,
        type: 'EXPENSE',
        originalDescription: 'PIX',
        suggestedDescription: null,
        suggestedCategoryId: null,
        suggestionSource: null,
        pluggyCategory: null,
        description: 'PIX',
        categoryId: null,
        include: true,
        matchedInvoiceCardId: null,
        matchedInvoiceMonth: null,
        invoicePaymentDecision: null,
        matchedTransferCardId: null,
        matchedTransferMemberId: null,
        matchedManualTransactionId,
        duplicateDecision: null,
        accountMapping: { cardId: 'card-1', paymentMethod: 'DEBIT', itemId: 'item-1' },
    }
}

describe('PluggyService.listPending', () => {
    let pluggyRepository: any
    let transactionRepository: any
    let sut: PluggyService

    beforeEach(() => {
        pluggyRepository = { findPendingByUserId: vi.fn() }
        transactionRepository = {
            findById: vi.fn(),
            findSummariesByIds: vi.fn().mockResolvedValue([
                { id: 'tx-1', description: 'Aluguel', date: new Date('2026-11-01T12:00:00Z') },
            ]),
        }
        sut = new PluggyService(
            pluggyRepository,
            {} as any,
            transactionRepository,
            {} as any,
            {} as any,
            {} as any,
            {} as any,
            {} as any,
            {} as any,
            {} as any,
        )
    })

    it('busca as duplicatas candidatas numa consulta só, sem repetir ids', async () => {
        pluggyRepository.findPendingByUserId.mockResolvedValue([
            pendingRow('a', 'tx-1'),
            pendingRow('b'),
            pendingRow('c', 'tx-1'),
            pendingRow('d', 'tx-sumiu'),
        ])

        const rows = await sut.listPending('user-1')

        expect(transactionRepository.findSummariesByIds).toHaveBeenCalledTimes(1)
        expect(transactionRepository.findSummariesByIds).toHaveBeenCalledWith(['tx-1', 'tx-sumiu'])
        expect(transactionRepository.findById).not.toHaveBeenCalled()
        expect(rows.map((r) => r.matchedManualTransactionDescription)).toEqual(['Aluguel', undefined, 'Aluguel', undefined])
        expect(rows[0].matchedManualTransactionDate).toBe('2026-11-01T12:00:00.000Z')
    })

    it('fila sem duplicatas não consulta transações', async () => {
        pluggyRepository.findPendingByUserId.mockResolvedValue([pendingRow('a'), pendingRow('b')])
        transactionRepository.findSummariesByIds.mockResolvedValue([])

        const rows = await sut.listPending('user-1')

        expect(rows).toHaveLength(2)
        expect(transactionRepository.findSummariesByIds).toHaveBeenCalledWith([])
    })
})
