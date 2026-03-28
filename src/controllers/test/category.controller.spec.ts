import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    ListCategoriesController,
    GetCategoryController,
    CreateCategoryController,
    UpdateCategoryController,
    DeleteCategoryController
} from '../category.controller'
import { ICategoryUseCase } from '../../types/usecases/category.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'

import { Category } from '@prisma/client'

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

describe('Category Controllers', () => {
    let mockCategoryService: Mocked<ICategoryUseCase>

    beforeEach(() => {
        mockCategoryService = {
            findAll: vi.fn(),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        } as unknown as Mocked<ICategoryUseCase>
    })

    describe('ListCategoriesController', () => {
        let sut: ListCategoriesController

        beforeEach(() => {
            sut = new ListCategoriesController(mockCategoryService)
        })

        it('should return 200 with categories on success', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockCategoryService.findAll.mockResolvedValueOnce([mockCategory])

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual([mockCategory])
            expect(mockCategoryService.findAll).toHaveBeenCalledWith('user-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockCategoryService.findAll.mockRejectedValueOnce({ statusCode: 400, message: 'Error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            const err = new Error('Generic error')
            mockCategoryService.findAll.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('GetCategoryController', () => {
        let sut: GetCategoryController

        beforeEach(() => {
            sut = new GetCategoryController(mockCategoryService)
        })

        it('should return 200 with category on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id' }
            mockCategoryService.findById.mockResolvedValueOnce(mockCategory)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockCategory)
            expect(mockCategoryService.findById).toHaveBeenCalledWith('user-id', 'cat-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id' }
            mockCategoryService.findById.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id' }
            const err = new Error('Generic error')
            mockCategoryService.findById.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('CreateCategoryController', () => {
        let sut: CreateCategoryController

        beforeEach(() => {
            sut = new CreateCategoryController(mockCategoryService)
        })

        it('should return 201 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { name: 'Food', color: '#ff0000', icon: 'food', type: 'EXPENSE' }
            }
            mockCategoryService.create.mockResolvedValueOnce(mockCategory)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(response.body).toEqual(mockCategory)
            expect(mockCategoryService.create).toHaveBeenCalledWith('user-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: {} }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { name: 'Food', color: '#ff0000', icon: 'food', type: 'EXPENSE' } }
            mockCategoryService.create.mockRejectedValueOnce({ statusCode: 400, message: 'Bad request' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { name: 'Food', color: '#ff0000', icon: 'food', type: 'EXPENSE' } }
            const err = new Error('Generic error')
            mockCategoryService.create.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('UpdateCategoryController', () => {
        let sut: UpdateCategoryController

        beforeEach(() => {
            sut = new UpdateCategoryController(mockCategoryService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                id: 'cat-id',
                body: { name: 'Updated Cat' }
            }
            mockCategoryService.update.mockResolvedValueOnce(mockCategory)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockCategoryService.update).toHaveBeenCalledWith('user-id', 'cat-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id', body: { type: 'INVALID_ENUM' } }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id', body: { name: 'Updated Cat' } }
            mockCategoryService.update.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id', body: { name: 'Updated Cat' } }
            const err = new Error('Generic error')
            mockCategoryService.update.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('DeleteCategoryController', () => {
        let sut: DeleteCategoryController

        beforeEach(() => {
            sut = new DeleteCategoryController(mockCategoryService)
        })

        it('should return 204 on success', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id' }
            mockCategoryService.delete.mockResolvedValueOnce(mockCategory)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(204)
            expect(mockCategoryService.delete).toHaveBeenCalledWith('user-id', 'cat-id')
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id' }
            const err = new Error('Generic error')
            mockCategoryService.delete.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id', id: 'cat-id' }
            mockCategoryService.delete.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })
    })
})
