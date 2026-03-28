import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { BulkSyncController } from '../sync.controller'
import { ISyncUseCase } from '../../types/usecases/sync.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'
import { SyncResponse } from '../../types/usecases/sync.usecase'

const mockSyncResponse: SyncResponse = {
    processed: 2,
    results: []
}

describe('Sync Controllers', () => {
    let mockSyncService: Mocked<ISyncUseCase>

    beforeEach(() => {
        mockSyncService = {
            bulkSync: vi.fn(),
        } as unknown as Mocked<ISyncUseCase>
    })

    describe('BulkSyncController', () => {
        let sut: BulkSyncController

        beforeEach(() => {
            sut = new BulkSyncController(mockSyncService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: [{ entity: 'transaction', action: 'create', data: {} }]
            }
            mockSyncService.bulkSync.mockResolvedValueOnce(mockSyncResponse)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockSyncService.bulkSync).toHaveBeenCalledWith('user-id', request.body)
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = { userId: 'user-id', body: 'invalid-body' } // Assuming schema expects Object

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: [{ entity: 'transaction', action: 'create', data: {} }]
            }
            const err = new Error('Generic error')
            mockSyncService.bulkSync.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: err.message, stack: err.stack })
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id',
                body: [{ entity: 'transaction', action: 'create', data: {} }]
            }
            mockSyncService.bulkSync.mockRejectedValueOnce({ statusCode: 400, message: 'Bad params' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
        })
    })
})
