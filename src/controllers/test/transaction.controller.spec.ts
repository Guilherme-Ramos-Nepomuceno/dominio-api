import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    ListTransactionsController,
    GetTransactionController,
    CreateTransactionController,
    UpdateTransactionController,
    DeleteTransactionController,
    DeleteAllTransactionsController,
    MarkAsPaidController,
    CancelTransactionController,
    CancelRecurrenceController,
    PayFullInvoiceController,
    PayPartialInvoiceController,
    GetPendingController,
    TransferController
} from '../transaction.controller'
import { ITransactionUseCase } from '../../types/usecases/transaction.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'
import { Prisma, Transaction, Category, Card } from '@prisma/client'
import { TransactionWithDetails } from '../../types/protocols/transaction-repository.protocol'

const mockDate = new Date()

const mockCategory: Category = {
    id: 'cat-id',
    name: 'Food',
    userId: 'user-id',
    type: 'EXPENSE',
    color: '#ff0000',
    icon: 'food',
    createdAt: mockDate,
    updatedAt: mockDate
}

const mockCard: Card = {
    id: 'card-id',
    name: 'My Card',
    userId: 'user-id',
    bankName: 'Nubank',
    lastDigits: '1234',
    hasCredit: true,
    hasDebit: false,
    kind: 'CARD',
    color: '#000000',
    limit: null,
    dueDate: 10,
    createdAt: mockDate,
    updatedAt: mockDate
}

const mockTransaction: TransactionWithDetails = {
    id: 'txn-id',
    userId: 'user-id',
    description: 'Groceries',
    amount: new Prisma.Decimal(100),
    type: 'EXPENSE',
    status: 'PAID',
    date: mockDate,
    recurrence: 'NONE',
    parentId: null,
    installments: null,
    currentInstallment: null,
    categoryId: 'cat-id',
    cardId: 'card-id',
    createdAt: mockDate,
    updatedAt: mockDate,
    category: mockCategory,
    card: mockCard,
    children: []
}

describe('Transaction Controllers', () => {
    let mockTransactionService: Mocked<ITransactionUseCase>

    beforeEach(() => {
        mockTransactionService = {
            findAll: vi.fn(),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            deleteAll: vi.fn(),
            markAsPaid: vi.fn(),
            cancel: vi.fn(),
            cancelRecurrence: vi.fn(),
            payFullInvoice: vi.fn(),
            payPartialInvoice: vi.fn(),
            getPendingVisible: vi.fn(),
            transfer: vi.fn(),
        } as unknown as Mocked<ITransactionUseCase>
    })

    describe('ListTransactionsController', () => {
        let sut: ListTransactionsController

        beforeEach(() => {
            sut = new ListTransactionsController(mockTransactionService)
        })

        it('should return 200 with data on success', async () => {
            const request: HttpRequest = { userId: 'user-id', query: { type: 'INCOME' } }
            mockTransactionService.findAll.mockResolvedValueOnce([mockTransaction])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual([mockTransaction])
            expect(mockTransactionService.findAll).toHaveBeenCalledWith('user-id', { month: undefined, type: 'INCOME', status: undefined, cardId: undefined, categoryId: undefined, compact: false })
        })

        it('should handle undefined query', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockTransactionService.findAll.mockResolvedValueOnce([mockTransaction])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.findAll).toHaveBeenCalledWith('user-id', { month: undefined, type: undefined, status: undefined, cardId: undefined, categoryId: undefined, compact: false })
        })

        it('compact=1 pede a lista enxuta', async () => {
            mockTransactionService.findAll.mockResolvedValueOnce([])

            await sut.handle({ userId: 'user-id', query: { compact: '1' } })

            expect(mockTransactionService.findAll).toHaveBeenCalledWith('user-id', expect.objectContaining({ compact: true }))
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', query: {} }
            mockTransactionService.findAll.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', query: {} }
            const err = new Error('Generic error')
            mockTransactionService.findAll.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('GetTransactionController', () => {
        let sut: GetTransactionController

        beforeEach(() => {
            sut = new GetTransactionController(mockTransactionService)
        })

        it('should return 200 with data on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.findById.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.findById).toHaveBeenCalledWith('user-id', 'txn-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.findById.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            const err = new Error('Generic error')
            mockTransactionService.findById.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('CreateTransactionController', () => {
        let sut: CreateTransactionController

        beforeEach(() => {
            sut = new CreateTransactionController(mockTransactionService)
        })

        it('should accept a transaction without category (absent or null)', async () => {
            const dateStr = new Date().toISOString()
            mockTransactionService.create.mockResolvedValue(mockTransaction)

            const absent = await sut.handle({ userId: 'user-id', body: { amount: 10, date: dateStr, type: 'EXPENSE', description: 'Padaria' } })
            const explicitNull = await sut.handle({ userId: 'user-id', body: { categoryId: null, amount: 10, date: dateStr, type: 'EXPENSE', description: 'Padaria' } })

            expect(absent.statusCode).toBe(201)
            expect(explicitNull.statusCode).toBe(201)
            expect(mockTransactionService.create).toHaveBeenLastCalledWith('user-id', expect.objectContaining({ categoryId: null }))
        })

        it('should return 201 on success resolving date properly', async () => {
            const dateStr = new Date().toISOString()
            const request: HttpRequest = {
                userId: 'user-id',
                body: { categoryId: 'cat', amount: 100, date: dateStr, type: 'INCOME', description: 'Salary' }
            }
            mockTransactionService.create.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(mockTransactionService.create).toHaveBeenCalledWith('user-id', expect.objectContaining({ date: new Date(dateStr) }))
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: {} }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { categoryId: 'cat', amount: 100, date: new Date().toISOString(), type: 'INCOME', description: 'Salary' } }
            mockTransactionService.create.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { categoryId: 'cat', amount: 100, date: new Date().toISOString(), type: 'INCOME', description: 'Salary' } }
            const err = new Error('Generic error')
            mockTransactionService.create.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('UpdateTransactionController', () => {
        let sut: UpdateTransactionController

        beforeEach(() => {
            sut = new UpdateTransactionController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'txn-id',
                body: { amount: 200 }
            }
            mockTransactionService.update.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.update).toHaveBeenCalledWith('user-id', 'txn-id', request.body)
        })

        it('should return 200 on success resolving date properly', async () => {
            const dateStr = new Date().toISOString()
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'txn-id',
                body: { date: dateStr }
            }
            mockTransactionService.update.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.update).toHaveBeenCalledWith('user-id', 'txn-id', { date: new Date(dateStr) })
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id', body: { amount: 'INVALID' } }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id', body: { amount: 200 } }
            mockTransactionService.update.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id', body: { amount: 200 } }
            const err = new Error('Generic error')
            mockTransactionService.update.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('DeleteTransactionController', () => {
        let sut: DeleteTransactionController

        beforeEach(() => {
            sut = new DeleteTransactionController(mockTransactionService)
        })

        it('should return 204 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.delete.mockResolvedValueOnce(undefined)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(204)
            expect(mockTransactionService.delete).toHaveBeenCalledWith('user-id', 'txn-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.delete.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            const err = new Error('Generic error')
            mockTransactionService.delete.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('DeleteAllTransactionsController', () => {
        let sut: DeleteAllTransactionsController

        beforeEach(() => {
            sut = new DeleteAllTransactionsController(mockTransactionService)
        })

        it('should return 200 with the deleted count on success', async () => {
            mockTransactionService.deleteAll.mockResolvedValueOnce({ deletedCount: 5 })

            const response = await sut.handle({ userId: 'user-id' })

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual({ deletedCount: 5 })
            expect(mockTransactionService.deleteAll).toHaveBeenCalledWith('user-id')
        })

        it('should return service error status code if provided', async () => {
            mockTransactionService.deleteAll.mockRejectedValueOnce({ statusCode: 500, message: 'Error' })

            const response = await sut.handle({ userId: 'user-id' })

            expect(response.statusCode).toBe(500)
        })
    })

    describe('MarkAsPaidController', () => {
        let sut: MarkAsPaidController

        beforeEach(() => {
            sut = new MarkAsPaidController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id', body: { cardId: 'card-1', confirmDate: '2023-01-01' } }
            mockTransactionService.markAsPaid.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.markAsPaid).toHaveBeenCalledWith('user-id', 'txn-id', 'card-1', '2023-01-01', undefined)
        })

        it('should handle undefined body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.markAsPaid.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.markAsPaid).toHaveBeenCalledWith('user-id', 'txn-id', undefined, undefined, undefined)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id', body: {} }
            mockTransactionService.markAsPaid.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id', body: {} }
            const err = new Error('Generic error')
            mockTransactionService.markAsPaid.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('CancelTransactionController', () => {
        let sut: CancelTransactionController

        beforeEach(() => {
            sut = new CancelTransactionController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.cancel.mockResolvedValueOnce(mockTransaction)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.cancel).toHaveBeenCalledWith('user-id', 'txn-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.cancel.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            const err = new Error('Generic error')
            mockTransactionService.cancel.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('CancelRecurrenceController', () => {
        let sut: CancelRecurrenceController

        beforeEach(() => {
            sut = new CancelRecurrenceController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.cancelRecurrence.mockResolvedValueOnce({ cancelledCount: 4 })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual({ cancelledCount: 4 })
            expect(mockTransactionService.cancelRecurrence).toHaveBeenCalledWith('user-id', 'txn-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            mockTransactionService.cancelRecurrence.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'txn-id' }
            const err = new Error('Generic error')
            mockTransactionService.cancelRecurrence.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('PayFullInvoiceController', () => {
        let sut: PayFullInvoiceController

        beforeEach(() => {
            sut = new PayFullInvoiceController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { cardId: 'card-1', month: '2023-10' } }
            mockTransactionService.payFullInvoice.mockResolvedValueOnce({ paidCount: 1 })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.payFullInvoice).toHaveBeenCalledWith('user-id', 'card-1', '2023-10')
        })

        it('should handle undefined body', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockTransactionService.payFullInvoice.mockResolvedValueOnce({ paidCount: 1 })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.payFullInvoice).toHaveBeenCalledWith('user-id', undefined, undefined)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { cardId: 'card-1', month: '2023-10' } }
            mockTransactionService.payFullInvoice.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { cardId: 'card-1', month: '2023-10' } }
            const err = new Error('Generic error')
            mockTransactionService.payFullInvoice.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('PayPartialInvoiceController', () => {
        let sut: PayPartialInvoiceController

        beforeEach(() => {
            sut = new PayPartialInvoiceController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { cardId: 'card-1', month: '2023-10', amount: 500 } }
            mockTransactionService.payPartialInvoice.mockResolvedValueOnce({ paidCount: 1 })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.payPartialInvoice).toHaveBeenCalledWith('user-id', 'card-1', '2023-10', 500)
        })

        it('should handle undefined body', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockTransactionService.payPartialInvoice.mockResolvedValueOnce({ paidCount: 1 })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.payPartialInvoice).toHaveBeenCalledWith('user-id', undefined, undefined, undefined)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { cardId: 'card-1', month: '2023-10', amount: 500 } }
            mockTransactionService.payPartialInvoice.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { cardId: 'card-1', month: '2023-10', amount: 500 } }
            const err = new Error('Generic error')
            mockTransactionService.payPartialInvoice.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('GetPendingController', () => {
        let sut: GetPendingController

        beforeEach(() => {
            sut = new GetPendingController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { creditCardIds: ['card-1'] } }
            mockTransactionService.getPendingVisible.mockResolvedValueOnce([mockTransaction])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.getPendingVisible).toHaveBeenCalledWith('user-id', ['card-1'])
        })

        it('should handle undefined body', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockTransactionService.getPendingVisible.mockResolvedValueOnce([mockTransaction])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.getPendingVisible).toHaveBeenCalledWith('user-id', [])
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { creditCardIds: ['card-1'] } }
            mockTransactionService.getPendingVisible.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { creditCardIds: ['card-1'] } }
            const err = new Error('Generic error')
            mockTransactionService.getPendingVisible.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })

    describe('TransferController', () => {
        let sut: TransferController

        beforeEach(() => {
            sut = new TransferController(mockTransactionService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { fromCardId: '1', toCardId: '2', amount: 100, description: 'transfer' } }
            mockTransactionService.transfer.mockResolvedValueOnce({ success: true })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.transfer).toHaveBeenCalledWith('user-id', '1', '2', 100, 'transfer')
        })

        it('should handle undefined body', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockTransactionService.transfer.mockResolvedValueOnce({ success: true })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockTransactionService.transfer).toHaveBeenCalledWith('user-id', undefined, undefined, undefined, undefined)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { fromCardId: '1', toCardId: '2', amount: 100, description: 'transfer' } }
            mockTransactionService.transfer.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { fromCardId: '1', toCardId: '2', amount: 100, description: 'transfer' } }
            const err = new Error('Generic error')
            mockTransactionService.transfer.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
        })
    })
})
