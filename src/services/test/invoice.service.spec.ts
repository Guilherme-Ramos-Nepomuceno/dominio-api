import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { InvoiceService } from '../invoice.service'
import { IInvoiceRepository } from '../../types/protocols/invoice-repository.protocol'
import { ICardRepository } from '../../types/protocols/card-repository.protocol'
import { ITransactionRepository, TransactionWithDetails } from '../../types/protocols/transaction-repository.protocol'
import { AppError } from '../../errors/AppError'

const mockDate = new Date()

const mockInvoice = {
    id: 'invoice-1',
    cardId: 'card-1',
    year: 2026,
    month: 3,
    closingDate: new Date(2026, 2, 3),
    dueDate: new Date(2026, 2, 10),
    createdAt: mockDate,
    updatedAt: mockDate,
}

const mockCard = {
    id: 'card-1',
    userId: 'user-id',
    name: 'Nubank',
    bankName: 'nubank',
    lastDigits: '1234',
    hasCredit: true,
    hasDebit: false,
    kind: 'CARD',
    color: '#000',
    limit: null,
    dueDate: 10,
    closingDate: 3,
    createdAt: mockDate,
    updatedAt: mockDate,
}

const mockTransaction: TransactionWithDetails = {
    id: 'tx-1',
    userId: 'user-id',
    description: 'Compra',
    amount: 100 as any,
    type: 'EXPENSE',
    status: 'PENDING',
    date: new Date(2026, 2, 15),
    isCasal: false,
    recurrence: 'NONE',
    parentId: null,
    installments: null,
    currentInstallment: null,
    categoryId: 'cat-1',
    cardId: 'card-1',
    paymentMethod: null,
    invoiceId: null,
    createdAt: mockDate,
    updatedAt: mockDate,
    category: null,
    card: null,
} as any

describe('InvoiceService', () => {
    let mockInvoiceRepository: Mocked<IInvoiceRepository>
    let mockCardRepository: Mocked<ICardRepository>
    let mockTransactionRepository: Mocked<ITransactionRepository>
    let sut: InvoiceService

    beforeEach(() => {
        mockInvoiceRepository = {
            create: vi.fn(),
            findByCardAndMonth: vi.fn(),
            findByCardsAndMonth: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            update: vi.fn(),
        }

        mockCardRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockTransactionRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllForCouple: vi.fn(),
            findById: vi.fn(),
            findByParentId: vi.fn(),
            findPendingByUserId: vi.fn(),
            findByCardAndMonth: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
            cancelSeriesFrom: vi.fn(),
            reassignCard: vi.fn(),
            delete: vi.fn(),
            deleteAllByUserId: vi.fn(),
            countByCategory: vi.fn(),
        } as any

        sut = new InvoiceService(mockInvoiceRepository, mockCardRepository, mockTransactionRepository)
    })

    describe('getOrCreateInvoice', () => {
        it('should throw if card is not found or not owned by the user', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)
            await expect(sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)).rejects.toThrow(new AppError('Cartão não encontrado', 404))

            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, userId: 'other-user' } as any)
            await expect(sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should throw if the card has no credit', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, hasCredit: false } as any)
            await expect(sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)).rejects.toThrow(new AppError('Esse cartão não tem fatura de crédito', 400))
        })

        it('should return the existing invoice without creating a new one', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCard as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce(mockInvoice as any)

            const result = await sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)

            expect(result).toEqual(mockInvoice)
            expect(mockInvoiceRepository.create).not.toHaveBeenCalled()
        })

        it('should create a new invoice using the card closing/due dates when none exists', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCard as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce(null)
            mockInvoiceRepository.create.mockResolvedValueOnce(mockInvoice as any)

            await sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)

            expect(mockInvoiceRepository.create).toHaveBeenCalledWith({
                cardId: 'card-1',
                year: 2026,
                month: 3,
                closingDate: new Date(2026, 2, 3),
                dueDate: new Date(2026, 2, 10),
            })
        })

        it('should roll the due date into the next month when the due day is <= the closing day', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, closingDate: 25, dueDate: 5 } as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce(null)
            mockInvoiceRepository.create.mockResolvedValueOnce(mockInvoice as any)

            await sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)

            expect(mockInvoiceRepository.create).toHaveBeenCalledWith(expect.objectContaining({
                closingDate: new Date(2026, 2, 25),
                dueDate: new Date(2026, 3, 5), // mês seguinte
            }))
        })

        it('should fall back to bank defaults when the card has no closing/due date set', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, closingDate: null, dueDate: null, bankName: 'nubank' } as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce(null)
            mockInvoiceRepository.create.mockResolvedValueOnce(mockInvoice as any)

            await sut.getOrCreateInvoice('user-id', 'card-1', 2026, 3)

            expect(mockInvoiceRepository.create).toHaveBeenCalledWith(expect.objectContaining({
                closingDate: new Date(2026, 2, 3), // default nubank: fecha dia 3
                dueDate: new Date(2026, 2, 10), // default nubank: vence dia 10
            }))
        })
    })

    describe('getOrCreateInvoicesForCards', () => {
        const cardA = { id: 'card-a', bankName: 'Nubank', closingDate: 3, dueDate: 10 }
        const cardB = { id: 'card-b', bankName: 'Nubank', closingDate: 3, dueDate: 10 }

        it('busca as faturas existentes numa consulta só e cria só as que faltam', async () => {
            mockInvoiceRepository.findByCardsAndMonth.mockResolvedValueOnce([{ ...mockInvoice, id: 'inv-a', cardId: 'card-a' }] as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce(null)
            mockInvoiceRepository.create.mockResolvedValueOnce({ ...mockInvoice, id: 'inv-b', cardId: 'card-b' } as any)

            const result = await sut.getOrCreateInvoicesForCards([cardA, cardB], 2026, 3)

            expect(mockInvoiceRepository.findByCardsAndMonth).toHaveBeenCalledWith(['card-a', 'card-b'], 2026, 3)
            expect(mockInvoiceRepository.create).toHaveBeenCalledTimes(1)
            expect(mockInvoiceRepository.create).toHaveBeenCalledWith(expect.objectContaining({ cardId: 'card-b', year: 2026, month: 3 }))
            expect(result.get('card-a')!.id).toBe('inv-a')
            expect(result.get('card-b')!.id).toBe('inv-b')
            // O cartão já veio carregado e conferido: não busca de novo.
            expect(mockCardRepository.findById).not.toHaveBeenCalled()
        })

        it('sem cartão não consulta', async () => {
            expect((await sut.getOrCreateInvoicesForCards([], 2026, 3)).size).toBe(0)
            expect(mockInvoiceRepository.findByCardsAndMonth).not.toHaveBeenCalled()
        })
    })

    describe('resolveInvoiceIdForDate', () => {
        it('should return undefined for a card without credit', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCard, hasCredit: false } as any)
            const result = await sut.resolveInvoiceIdForDate('card-1', new Date(2026, 2, 15))
            expect(result).toBeUndefined()
        })

        it('should resolve to the same month invoice when the purchase is before closing', async () => {
            mockCardRepository.findById.mockResolvedValue(mockCard as any) // fecha dia 3
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce({ ...mockInvoice, year: 2026, month: 3 } as any)

            const result = await sut.resolveInvoiceIdForDate('card-1', new Date(2026, 2, 2, 12)) // 2 de março

            expect(result).toBe('invoice-1')
            expect(mockInvoiceRepository.findByCardAndMonth).toHaveBeenCalledWith('card-1', 2026, 3)
        })

        it('should roll forward to the next month invoice when the purchase is on/after closing', async () => {
            mockCardRepository.findById.mockResolvedValue(mockCard as any) // fecha dia 3
            mockInvoiceRepository.findByCardAndMonth
                .mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-march', year: 2026, month: 3, closingDate: new Date(2026, 2, 3) } as any)
                .mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-april', year: 2026, month: 4 } as any)

            const result = await sut.resolveInvoiceIdForDate('card-1', new Date(2026, 2, 5, 12)) // 5 de março, já fechou

            expect(result).toBe('invoice-april')
            expect(mockInvoiceRepository.findByCardAndMonth).toHaveBeenNthCalledWith(2, 'card-1', 2026, 4)
        })
    })

    describe('updateInvoice', () => {
        it('should throw if card is not found or not owned', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)
            await expect(sut.updateInvoice('user-id', 'card-1', 2026, 3, { closingDate: mockDate.toISOString() })).rejects.toThrow(AppError)
        })

        it('should update only the specific invoice occurrence, not the card default', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCard as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce(mockInvoice as any)
            mockInvoiceRepository.update.mockResolvedValueOnce({ ...mockInvoice, closingDate: new Date(2026, 2, 4) } as any)

            const isoDate = new Date(2026, 2, 4).toISOString()
            const result = await sut.updateInvoice('user-id', 'card-1', 2026, 3, { closingDate: isoDate })

            expect(mockInvoiceRepository.update).toHaveBeenCalledWith('invoice-1', { closingDate: new Date(isoDate) })
            expect(mockCardRepository.update).not.toHaveBeenCalled()
            expect(result.closingDate).toEqual(new Date(2026, 2, 4))
        })
    })

    describe('moveTransactionInvoice', () => {
        it('should throw if transaction is not found or not owned', async () => {
            mockTransactionRepository.findById.mockResolvedValueOnce(null)
            await expect(sut.moveTransactionInvoice('user-id', 'tx-1', 'next')).rejects.toThrow(new AppError('Transação não encontrada', 404))

            mockTransactionRepository.findById.mockResolvedValueOnce({ ...mockTransaction, userId: 'other-user' })
            await expect(sut.moveTransactionInvoice('user-id', 'tx-1', 'next')).rejects.toThrow(new AppError('Transação não encontrada', 404))
        })

        it('should throw if the transaction has no card', async () => {
            mockTransactionRepository.findById.mockResolvedValueOnce({ ...mockTransaction, cardId: null })
            await expect(sut.moveTransactionInvoice('user-id', 'tx-1', 'next')).rejects.toThrow(new AppError('Essa transação não está vinculada a um cartão', 400))
        })

        it('should move a transaction with an already-assigned invoice to the next month', async () => {
            mockTransactionRepository.findById.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-march' })
            mockCardRepository.findById.mockResolvedValue(mockCard as any)
            mockInvoiceRepository.findById.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-march', year: 2026, month: 3 } as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-april', year: 2026, month: 4 } as any)
            mockTransactionRepository.update.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-april' })

            const result = await sut.moveTransactionInvoice('user-id', 'tx-1', 'next')

            expect(mockTransactionRepository.update).toHaveBeenCalledWith('tx-1', { invoiceId: 'invoice-april' })
            expect(result.invoiceId).toBe('invoice-april')
        })

        it('should move to the previous month', async () => {
            mockTransactionRepository.findById.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-march' })
            mockCardRepository.findById.mockResolvedValue(mockCard as any)
            mockInvoiceRepository.findById.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-march', year: 2026, month: 3 } as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-february', year: 2026, month: 2 } as any)
            mockTransactionRepository.update.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-february' })

            const result = await sut.moveTransactionInvoice('user-id', 'tx-1', 'previous')

            expect(mockInvoiceRepository.findByCardAndMonth).toHaveBeenCalledWith('card-1', 2026, 2)
            expect(result.invoiceId).toBe('invoice-february')
        })

        it('should wrap the year when moving next from December or previous from January', async () => {
            mockTransactionRepository.findById.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-dec' })
            mockCardRepository.findById.mockResolvedValue(mockCard as any)
            mockInvoiceRepository.findById.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-dec', year: 2026, month: 12 } as any)
            mockInvoiceRepository.findByCardAndMonth.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-jan-27', year: 2027, month: 1 } as any)
            mockTransactionRepository.update.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-jan-27' })

            await sut.moveTransactionInvoice('user-id', 'tx-1', 'next')

            expect(mockInvoiceRepository.findByCardAndMonth).toHaveBeenCalledWith('card-1', 2027, 1)
        })

        it('should resolve a fallback invoice by date when the transaction has none assigned yet (legacy), then move one step beyond it', async () => {
            // Sem invoiceId, o "atual" é resolvido pela data (15/03, já fechou dia 3 →
            // já é fatura de abril) — "next" a partir daí move pra maio.
            mockTransactionRepository.findById.mockResolvedValueOnce({ ...mockTransaction, invoiceId: null, date: new Date(2026, 2, 15) })
            mockCardRepository.findById.mockResolvedValue(mockCard as any) // fecha dia 3
            mockInvoiceRepository.findByCardAndMonth
                .mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-march', year: 2026, month: 3, closingDate: new Date(2026, 2, 3) } as any)
                .mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-april', year: 2026, month: 4 } as any)
                .mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-may', year: 2026, month: 5 } as any)
            mockInvoiceRepository.findById.mockResolvedValueOnce({ ...mockInvoice, id: 'invoice-april', year: 2026, month: 4 } as any)
            mockTransactionRepository.update.mockResolvedValueOnce({ ...mockTransaction, invoiceId: 'invoice-may' })

            const result = await sut.moveTransactionInvoice('user-id', 'tx-1', 'next')

            expect(mockTransactionRepository.update).toHaveBeenCalledWith('tx-1', { invoiceId: 'invoice-may' })
            expect(result.invoiceId).toBe('invoice-may')
        })
    })
})
