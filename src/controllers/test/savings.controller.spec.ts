import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    ListSavingsController,
    GetSavingsController,
    CreateSavingsController,
    UpdateSavingsController,
    DeleteSavingsController
} from '../savings.controller'
import { ISavingsUseCase } from '../../types/usecases/savings.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'

import { Prisma, SavingsGoal, Card } from '@prisma/client'
import { SavingsWithCard } from '../../types/protocols/savings-repository.protocol'

const mockDate = new Date()

const mockCard: Card = {
    id: 'card-id',
    name: 'My Card',
    userId: 'user-id',
    bankName: 'Nubank',
    lastDigits: '1234',
    hasCredit: false,
    hasDebit: true,
    kind: 'CARD',
    color: '#000000',
    limit: null,
    dueDate: 10,
    createdAt: mockDate,
    updatedAt: mockDate
}

const mockSavings: SavingsWithCard = {
    id: 'savings-id',
    userId: 'user-id',
    name: 'Emergency Fund',
    targetAmount: new Prisma.Decimal(5000),
    currentAmount: new Prisma.Decimal(1000),
    icon: 'PiggyBank',
    cardId: 'card-id',
    createdAt: mockDate,
    updatedAt: mockDate,
    card: mockCard
}

describe('Savings Controllers', () => {
    let mockSavingsService: Mocked<ISavingsUseCase>

    beforeEach(() => {
        mockSavingsService = {
            findAll: vi.fn(),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        } as unknown as Mocked<ISavingsUseCase>
    })

    describe('ListSavingsController', () => {
        let sut: ListSavingsController

        beforeEach(() => {
            sut = new ListSavingsController(mockSavingsService)
        })

        it('should return 200 with savings on success', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockSavingsService.findAll.mockResolvedValueOnce([mockSavings])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual([mockSavings])
            expect(mockSavingsService.findAll).toHaveBeenCalledWith('user-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockSavingsService.findAll.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            const err = new Error('Generic error')
            mockSavingsService.findAll.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetSavingsController', () => {
        let sut: GetSavingsController

        beforeEach(() => {
            sut = new GetSavingsController(mockSavingsService)
        })

        it('should return 200 with savings on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id' }
            mockSavingsService.findById.mockResolvedValueOnce(mockSavings)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockSavings)
            expect(mockSavingsService.findById).toHaveBeenCalledWith('user-id', 'savings-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id' }
            mockSavingsService.findById.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id' }
            const err = new Error('Generic error')
            mockSavingsService.findById.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('CreateSavingsController', () => {
        let sut: CreateSavingsController

        beforeEach(() => {
            sut = new CreateSavingsController(mockSavingsService)
        })

        it('should return 201 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Emergency Fund', targetAmount: 1000, cardId: 'card-1' }
            }
            mockSavingsService.create.mockResolvedValueOnce(mockSavings)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(response.body).toEqual(mockSavings)
            expect(mockSavingsService.create).toHaveBeenCalledWith('user-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: {} }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Emergency Fund', targetAmount: 1000, cardId: 'card-1' }
            }
            mockSavingsService.create.mockRejectedValueOnce({ statusCode: 400, message: 'Bad request' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Emergency Fund', targetAmount: 1000, cardId: 'card-1' }
            }
            const err = new Error('Generic error')
            mockSavingsService.create.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('UpdateSavingsController', () => {
        let sut: UpdateSavingsController

        beforeEach(() => {
            sut = new UpdateSavingsController(mockSavingsService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'savings-id',
                body: { name: 'Updated Fund' }
            }
            mockSavingsService.update.mockResolvedValueOnce(mockSavings)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockSavingsService.update).toHaveBeenCalledWith('user-id', 'savings-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id', body: { targetAmount: 'invalid-type' } }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'savings-id',
                body: { name: 'Updated Fund' }
            }
            mockSavingsService.update.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'savings-id',
                body: { name: 'Updated Fund' }
            }
            const err = new Error('Generic error')
            mockSavingsService.update.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('DeleteSavingsController', () => {
        let sut: DeleteSavingsController

        beforeEach(() => {
            sut = new DeleteSavingsController(mockSavingsService)
        })

        it('should return 204 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id' }
            mockSavingsService.delete.mockResolvedValueOnce(mockSavings)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(204)
            expect(mockSavingsService.delete).toHaveBeenCalledWith('user-id', 'savings-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id' }
            mockSavingsService.delete.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'savings-id' }
            const err = new Error('Generic error')
            mockSavingsService.delete.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })
})
