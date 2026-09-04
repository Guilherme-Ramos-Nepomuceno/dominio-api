import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    ListCardsController,
    GetCardController,
    CreateCardController,
    UpdateCardController,
    DeleteCardController,
    MergeCardController
} from '../card.controller'
import { ICardUseCase } from '../../types/usecases/card.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'

import { Card } from '@prisma/client'
import { CardResponse } from '../../types/usecases/card.usecase'
import { CardWithSavings } from '../../types/protocols/card-repository.protocol'

const mockDate = new Date()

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

const mockCardWithSavings: CardWithSavings = {
    ...mockCard,
    savings: []
}

const mockCardResponse: CardResponse = {
    ...mockCardWithSavings,
    spentAmount: 0,
    calculatedBalance: 0,
    investmentTotal: 0
}

describe('Card Controllers', () => {
    let mockCardService: Mocked<ICardUseCase>

    beforeEach(() => {
        mockCardService = {
            findAll: vi.fn(),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            merge: vi.fn(),
        } as unknown as Mocked<ICardUseCase>
    })

    describe('ListCardsController', () => {
        let sut: ListCardsController

        beforeEach(() => {
            sut = new ListCardsController(mockCardService)
        })

        it('should return 200 with cards on success', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockCardService.findAll.mockResolvedValueOnce([mockCardResponse])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual([mockCardResponse])
            expect(mockCardService.findAll).toHaveBeenCalledWith('user-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockCardService.findAll.mockRejectedValueOnce({ statusCode: 500, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Error' })
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            const err = new Error('Generic error')
            mockCardService.findAll.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetCardController', () => {
        let sut: GetCardController

        beforeEach(() => {
            sut = new GetCardController(mockCardService)
        })

        it('should return 200 with card on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id' }
            mockCardService.findById.mockResolvedValueOnce(mockCardWithSavings)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockCardWithSavings)
            expect(mockCardService.findById).toHaveBeenCalledWith('user-id', 'card-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id' }
            mockCardService.findById.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id' }
            const err = new Error('Generic error')
            mockCardService.findById.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('CreateCardController', () => {
        let sut: CreateCardController

        beforeEach(() => {
            sut = new CreateCardController(mockCardService)
        })

        it('should return 201 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'My Card', bankName: 'Nubank', lastDigits: '1234', hasCredit: true, hasDebit: false, color: '#000000', limit: 1000, dueDate: 10 }
            }
            mockCardService.create.mockResolvedValueOnce(mockCard)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(response.body).toEqual(mockCard)
            expect(mockCardService.create).toHaveBeenCalledWith('user-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: {} }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'My Card', bankName: 'Nubank', lastDigits: '1234', hasCredit: true, hasDebit: false, color: '#000000', limit: 1000, dueDate: 10 }
            }
            const err = new Error('Generic error')
            mockCardService.create.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'My Card', bankName: 'Nubank', lastDigits: '1234', hasCredit: true, hasDebit: false, color: '#000000', limit: 1000, dueDate: 10 }
            }
            mockCardService.create.mockRejectedValueOnce({ statusCode: 400, message: 'Bad request' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
            expect(response.body).toEqual({ message: 'Bad request' })
        })
    })

    describe('UpdateCardController', () => {
        let sut: UpdateCardController

        beforeEach(() => {
            sut = new UpdateCardController(mockCardService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'card-id',
                body: { name: 'Updated Card' }
            }
            mockCardService.update.mockResolvedValueOnce(mockCard)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockCardService.update).toHaveBeenCalledWith('user-id', 'card-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id', body: { dueDate: 999 } }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id', body: { name: 'Updated Card' } }
            const err = new Error('Generic error')
            mockCardService.update.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id', body: { name: 'Updated Card' } }
            mockCardService.update.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
            expect(response.body).toEqual({ message: 'Not found' })
        })
    })

    describe('DeleteCardController', () => {
        let sut: DeleteCardController

        beforeEach(() => {
            sut = new DeleteCardController(mockCardService)
        })

        it('should return 204 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id' }
            mockCardService.delete.mockResolvedValueOnce(mockCard)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(204)
            expect(mockCardService.delete).toHaveBeenCalledWith('user-id', 'card-id')
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id' }
            const err = new Error('Generic error')
            mockCardService.delete.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-id' }
            mockCardService.delete.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
            expect(response.body).toEqual({ message: 'Not found' })
        })
    })

    describe('MergeCardController', () => {
        let sut: MergeCardController

        beforeEach(() => {
            sut = new MergeCardController(mockCardService)
        })

        it('should return 200 with merged card on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-1', body: { mergeCardId: 'card-2' } }
            mockCardService.merge.mockResolvedValueOnce(mockCard)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockCard)
            expect(mockCardService.merge).toHaveBeenCalledWith('user-id', 'card-1', 'card-2')
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-1', body: {} }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-1', body: { mergeCardId: 'card-2' } }
            mockCardService.merge.mockRejectedValueOnce({ statusCode: 400, message: 'Selecione dois cartões diferentes.' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
            expect(response.body).toEqual({ message: 'Selecione dois cartões diferentes.' })
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'card-1', body: { mergeCardId: 'card-2' } }
            const err = new Error('Generic error')
            mockCardService.merge.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })
})
