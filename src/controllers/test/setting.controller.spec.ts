import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { GetSettingController, UpsertSettingController } from '../setting.controller'
import { ISettingUseCase } from '../../types/usecases/setting.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'
import { Prisma, Setting } from '@prisma/client'

const mockDate = new Date()

const mockSetting: Setting = {
    id: 'setting-id',
    userId: 'user-id',
    spendingGoal: new Prisma.Decimal(5000),
    currency: 'BRL',
    firstDayOfWeek: 0,
    categoryGoals: null,
    createdAt: mockDate,
    updatedAt: mockDate
}

describe('Setting Controllers', () => {
    let mockSettingService: Mocked<ISettingUseCase>

    beforeEach(() => {
        mockSettingService = {
            get: vi.fn(),
            upsert: vi.fn(),
        } as unknown as Mocked<ISettingUseCase>
    })

    describe('GetSettingController', () => {
        let sut: GetSettingController

        beforeEach(() => {
            sut = new GetSettingController(mockSettingService)
        })

        it('should return 200 with setting on success', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockSettingService.get.mockResolvedValueOnce(mockSetting)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockSetting)
            expect(mockSettingService.get).toHaveBeenCalledWith('user-id', 'user-id')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            mockSettingService.get.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id' }
            const err = new Error('Generic error')
            mockSettingService.get.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })
    })

    describe('UpsertSettingController', () => {
        let sut: UpsertSettingController

        beforeEach(() => {
            sut = new UpsertSettingController(mockSettingService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { theme: 'DARK', currency: 'BRL' }
            }
            mockSettingService.upsert.mockResolvedValueOnce(mockSetting)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockSettingService.upsert).toHaveBeenCalledWith('user-id', request.body, 'user-id')
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: { spendingGoal: -100 } }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { theme: 'DARK', currency: 'BRL' }
            }
            const err = new Error('Generic error')
            mockSettingService.upsert.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: { theme: 'DARK', currency: 'BRL' }
            }
            mockSettingService.upsert.mockRejectedValueOnce({ statusCode: 404, message: 'Not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
            expect(response.body).toEqual({ message: 'Not found' })
        })
    })
})
