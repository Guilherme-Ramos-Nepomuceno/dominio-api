import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    GetMonthDataController,
    GetTotalBalanceController,
    GetCardInvoicesController,
    GetCategoryBreakdownController,
    GetCategoryAlertsController
} from '../stats.controller'
import { IStatsUseCase } from '../../types/usecases/stats.usecase'
import { HttpRequest } from '../../presentation/protocols'

import {
    MonthDataResponse,
    TotalBalanceResponse,
    CardInvoiceResponse,
    CategoryBreakdownResponse,
    CategoryAlertsResponse
} from '../../types/usecases/stats.usecase'

const mockMonthData: MonthDataResponse = {
    month: '10',
    income: 100,
    expense: 50,
    balance: 50,
    transactionCount: 10
}

const mockTotalBalance: TotalBalanceResponse = {
    checkingBalance: 500,
    totalBalance: 1000,
    totalSavings: 500,
    income: 200,
    expense: 100
}

const mockCardInvoice: CardInvoiceResponse = {
    card: {
        id: 'card-1',
        name: 'Nubank',
        bankName: 'Nubank',
        lastDigits: '1234',
        color: '#000000',
        limit: 1000,
        dueDate: 10
    },
    transactions: [],
    total: 100,
    totalPending: 50,
    pendingCount: 1
}

const mockCategoryBreakdown: CategoryBreakdownResponse = {
    categories: [{ categoryId: 'cat-1' }],
    spendingGoal: 5000
}

const mockCategoryAlerts: CategoryAlertsResponse = {
    alerts: [{ alert: 'limit exceeded' }],
    totalExpenses: 6000,
    spendingGoal: 5000,
    overBudget: true
}

describe('Stats Controllers', () => {
    let mockStatsService: Mocked<IStatsUseCase>
    const request: HttpRequest = { userId: 'user-id', params: { year: '2023', month: '10' } }

    beforeEach(() => {
        mockStatsService = {
            getMonthData: vi.fn(),
            getTotalBalance: vi.fn(),
            getCardInvoices: vi.fn(),
            getCategoryBreakdown: vi.fn(),
            getCategoryAlerts: vi.fn(),
        } as unknown as Mocked<IStatsUseCase>
    })

    describe('GetMonthDataController', () => {
        let sut: GetMonthDataController

        beforeEach(() => {
            sut = new GetMonthDataController(mockStatsService)
        })

        it('should return 200 with month data on success', async () => {
            mockStatsService.getMonthData.mockResolvedValueOnce(mockMonthData)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockMonthData)
            expect(mockStatsService.getMonthData).toHaveBeenCalledWith('user-id', 2023, 10)
        })

        it('should return service error status code if provided', async () => {
            mockStatsService.getMonthData.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should handle undefined query', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockStatsService.getMonthData.mockResolvedValueOnce(mockMonthData)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getMonthData).toHaveBeenCalledWith('user-id', NaN, NaN)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const err = new Error('Generic error')
            mockStatsService.getMonthData.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetTotalBalanceController', () => {
        let sut: GetTotalBalanceController

        beforeEach(() => {
            sut = new GetTotalBalanceController(mockStatsService)
        })

        it('should return 200 on success', async () => {
            mockStatsService.getTotalBalance.mockResolvedValueOnce(mockTotalBalance)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getTotalBalance).toHaveBeenCalledWith('user-id', 2023, 10)
        })

        it('should return service error status code if provided', async () => {
            mockStatsService.getTotalBalance.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should handle undefined query', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockStatsService.getTotalBalance.mockResolvedValueOnce(mockTotalBalance)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getTotalBalance).toHaveBeenCalledWith('user-id', NaN, NaN)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const err = new Error('Generic error')
            mockStatsService.getTotalBalance.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetCardInvoicesController', () => {
        let sut: GetCardInvoicesController

        beforeEach(() => {
            sut = new GetCardInvoicesController(mockStatsService)
        })

        it('should return 200 on success', async () => {
            mockStatsService.getCardInvoices.mockResolvedValueOnce([mockCardInvoice])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getCardInvoices).toHaveBeenCalledWith('user-id', 2023, 10)
        })

        it('should return service error status code if provided', async () => {
            mockStatsService.getCardInvoices.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should handle undefined query', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockStatsService.getCardInvoices.mockResolvedValueOnce([mockCardInvoice])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getCardInvoices).toHaveBeenCalledWith('user-id', NaN, NaN)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const err = new Error('Generic error')
            mockStatsService.getCardInvoices.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetCategoryBreakdownController', () => {
        let sut: GetCategoryBreakdownController

        beforeEach(() => {
            sut = new GetCategoryBreakdownController(mockStatsService)
        })

        it('should return 200 on success', async () => {
            mockStatsService.getCategoryBreakdown.mockResolvedValueOnce(mockCategoryBreakdown)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getCategoryBreakdown).toHaveBeenCalledWith('user-id', 2023, 10)
        })

        it('should return service error status code if provided', async () => {
            mockStatsService.getCategoryBreakdown.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should handle undefined query', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockStatsService.getCategoryBreakdown.mockResolvedValueOnce(mockCategoryBreakdown)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getCategoryBreakdown).toHaveBeenCalledWith('user-id', NaN, NaN)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const err = new Error('Generic error')
            mockStatsService.getCategoryBreakdown.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetCategoryAlertsController', () => {
        let sut: GetCategoryAlertsController

        beforeEach(() => {
            sut = new GetCategoryAlertsController(mockStatsService)
        })

        it('should return 200 on success', async () => {
            mockStatsService.getCategoryAlerts.mockResolvedValueOnce(mockCategoryAlerts)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getCategoryAlerts).toHaveBeenCalledWith('user-id', 2023, 10)
        })

        it('should return service error status code if provided', async () => {
            mockStatsService.getCategoryAlerts.mockRejectedValueOnce({ statusCode: 404, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should handle undefined query', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockStatsService.getCategoryAlerts.mockResolvedValueOnce(mockCategoryAlerts)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockStatsService.getCategoryAlerts).toHaveBeenCalledWith('user-id', NaN, NaN)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const err = new Error('Generic error')
            mockStatsService.getCategoryAlerts.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })
})
