import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    ListGoalsController,
    GetGoalController,
    CreateGoalController,
    UpdateGoalController,
    DeleteGoalController
} from '../goal.controller'
import { IGoalUseCase } from '../../types/usecases/goal.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'

import { Prisma, Goal } from '@prisma/client'

const mockDate = new Date()

const mockGoal: Goal = {
    id: 'goal-id',
    userId: 'user-id',
    name: 'Vacation',
    targetAmount: new Prisma.Decimal(5000),
    currentAmount: new Prisma.Decimal(0),
    deadline: mockDate,
    icon: 'airplane',
    createdAt: mockDate,
    updatedAt: mockDate
}

describe('Goal Controllers', () => {
    let mockGoalService: Mocked<IGoalUseCase>

    beforeEach(() => {
        mockGoalService = {
            findAll: vi.fn(),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        } as unknown as Mocked<IGoalUseCase>
    })

    describe('ListGoalsController', () => {
        let sut: ListGoalsController

        beforeEach(() => {
            sut = new ListGoalsController(mockGoalService)
        })

        it('should return 200 with goals on success', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockGoalService.findAll.mockResolvedValueOnce([mockGoal])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual([mockGoal])
            expect(mockGoalService.findAll).toHaveBeenCalledWith('user-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockGoalService.findAll.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            const err = new Error('Generic error')
            mockGoalService.findAll.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetGoalController', () => {
        let sut: GetGoalController

        beforeEach(() => {
            sut = new GetGoalController(mockGoalService)
        })

        it('should return 200 with goal on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id' }
            mockGoalService.findById.mockResolvedValueOnce(mockGoal)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockGoal)
            expect(mockGoalService.findById).toHaveBeenCalledWith('user-id', 'goal-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id' }
            mockGoalService.findById.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id' }
            const err = new Error('Generic error')
            mockGoalService.findById.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('CreateGoalController', () => {
        let sut: CreateGoalController

        beforeEach(() => {
            sut = new CreateGoalController(mockGoalService)
        })

        it('should return 201 on success', async () => {
            const date = new Date()
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Vacation', targetAmount: 5000, currentAmount: 0, deadline: date.toISOString() }
            }
            mockGoalService.create.mockResolvedValueOnce(mockGoal)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(response.body).toEqual(mockGoal)
            expect(mockGoalService.create).toHaveBeenCalledWith('user-id', expect.objectContaining({
                name: 'Vacation',
                targetAmount: 5000,
                currentAmount: 0,
                deadline: date
            }))
        })

        it('should return 201 on success without deadline', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Vacation', targetAmount: 5000, currentAmount: 0 }
            }
            mockGoalService.create.mockResolvedValueOnce(mockGoal)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(mockGoalService.create).toHaveBeenCalledWith('user-id', expect.objectContaining({
                name: 'Vacation',
                targetAmount: 5000,
                currentAmount: 0,
                deadline: undefined
            }))
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: {} }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const date = new Date()
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Vacation', targetAmount: 5000, currentAmount: 0, deadline: date.toISOString() }
            }
            mockGoalService.create.mockRejectedValueOnce({ statusCode: 400, message: 'Bad request' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const date = new Date()
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Vacation', targetAmount: 5000, currentAmount: 0, deadline: date.toISOString() }
            }
            const err = new Error('Generic error')
            mockGoalService.create.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('UpdateGoalController', () => {
        let sut: UpdateGoalController

        beforeEach(() => {
            sut = new UpdateGoalController(mockGoalService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'goal-id',
                body: { name: 'Updated Goal' }
            }
            mockGoalService.update.mockResolvedValueOnce(mockGoal)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockGoalService.update).toHaveBeenCalledWith('user-id', 'goal-id', request.body)
        })

        it('should parse deadline to Date if provided', async () => {
            const date = new Date()
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'goal-id',
                body: { deadline: date.toISOString() }
            }
            mockGoalService.update.mockResolvedValueOnce(mockGoal)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockGoalService.update).toHaveBeenCalledWith('user-id', 'goal-id', { deadline: date })
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id', body: { targetAmount: -1 } }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'goal-id',
                body: { name: 'Updated Goal' }
            }
            mockGoalService.update.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'goal-id',
                body: { name: 'Updated Goal' }
            }
            const err = new Error('Generic error')
            mockGoalService.update.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('DeleteGoalController', () => {
        let sut: DeleteGoalController

        beforeEach(() => {
            sut = new DeleteGoalController(mockGoalService)
        })

        it('should return 204 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id' }
            mockGoalService.delete.mockResolvedValueOnce(undefined)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(204)
            expect(mockGoalService.delete).toHaveBeenCalledWith('user-id', 'goal-id')
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id' }
            const err = new Error('Generic error')
            mockGoalService.delete.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'goal-id' }
            mockGoalService.delete.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })
    })
})
