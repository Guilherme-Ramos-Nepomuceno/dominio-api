import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { GetProfileController, UpdateProfileController, DeleteAccountController } from '../user.controller'
import { IUserUseCase } from '../../types/usecases/user.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'
import { UserProfileResponse } from '../../types/usecases/user.usecase'

const mockDate = new Date()

const mockUserProfile: UserProfileResponse = {
    id: 'user-id-123',
    email: 'test@example.com',
    name: 'Test User',
    createdAt: mockDate
}

const mockUpdateProfile: Partial<UserProfileResponse> = {
    id: 'user-id-123',
    name: 'Updated Name'
}

describe('User Controllers', () => {
    let mockUserService: Mocked<IUserUseCase>

    beforeEach(() => {
        mockUserService = {
            getProfile: vi.fn(),
            updateProfile: vi.fn(),
            deleteAccount: vi.fn(),
        } as unknown as Mocked<IUserUseCase>
    })

    describe('GetProfileController', () => {
        let sut: GetProfileController

        beforeEach(() => {
            sut = new GetProfileController(mockUserService)
        })

        it('should return 200 with user profile data', async () => {
            const request: HttpRequest = { userId: 'user-id-123' }
            mockUserService.getProfile.mockResolvedValueOnce(mockUserProfile)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toEqual(mockUserProfile)
            expect(mockUserService.getProfile).toHaveBeenCalledWith('user-id-123')
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id-123' }
            mockUserService.getProfile.mockRejectedValueOnce({ statusCode: 404, message: 'User not found' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(404)
            expect(response.body).toEqual({ message: 'User not found' })
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id-123' }
            const err = new Error('Generic error')
            mockUserService.getProfile.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Erro interno do servidor' })
        })
    })

    describe('UpdateProfileController', () => {
        let sut: UpdateProfileController

        beforeEach(() => {
            sut = new UpdateProfileController(mockUserService)
        })

        it('should return 200 on successful update', async () => {
            const request: HttpRequest = {
                userId: 'user-id-123',
                body: { name: 'Updated Name' }
            }
            mockUserService.updateProfile.mockResolvedValueOnce(mockUpdateProfile)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(mockUserService.updateProfile).toHaveBeenCalledWith('user-id-123', { name: 'Updated Name' })
        })

        it('repassa a senha atual junto com o e-mail novo, para o serviço conferir', async () => {
            mockUserService.updateProfile.mockResolvedValueOnce(mockUpdateProfile)

            await sut.handle({ userId: 'user-id-123', body: { email: 'novo@example.com', currentPassword: 'certa' } })

            expect(mockUserService.updateProfile).toHaveBeenCalledWith('user-id-123', { email: 'novo@example.com', currentPassword: 'certa' })
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = {
                userId: 'user-id-123',
                body: { email: 'invalid-email' }
            }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
            expect(mockUserService.updateProfile).not.toHaveBeenCalled()
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                userId: 'user-id-123',
                body: { name: 'Updated Name' }
            }
            mockUserService.updateProfile.mockRejectedValueOnce({ statusCode: 400, message: 'Bad request' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
            expect(response.body).toEqual({ message: 'Bad request' })
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                userId: 'user-id-123',
                body: { name: 'Updated Name' }
            }
            const err = new Error('Generic error')
            mockUserService.updateProfile.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Erro interno do servidor' })
        })
    })

    describe('DeleteAccountController', () => {
        let sut: DeleteAccountController

        beforeEach(() => {
            sut = new DeleteAccountController(mockUserService)
        })

        it('should return 204 on successful deletion', async () => {
            const request: HttpRequest = { userId: 'user-id-123', baseUserId: 'user-id-123', body: { password: 'senha' } }
            mockUserService.deleteAccount.mockResolvedValueOnce(undefined)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(204)
            expect(response.body).toBeNull()
            expect(mockUserService.deleteAccount).toHaveBeenCalledWith('user-id-123', 'senha')
        })

        it('exclui quem fez login, nunca a conta do casal ativa no header', async () => {
            const request: HttpRequest = { userId: 'couple-id', baseUserId: 'user-id-123', body: { password: 'senha' } }
            mockUserService.deleteAccount.mockResolvedValueOnce(undefined)

            await sut.handle(request)

            expect(mockUserService.deleteAccount).toHaveBeenCalledWith('user-id-123', 'senha')
        })

        it('exige a senha', async () => {
            const request: HttpRequest = { userId: 'user-id-123', baseUserId: 'user-id-123', body: {} }

            await expect(sut.handle(request)).rejects.toBeInstanceOf(ValidationException)
            expect(mockUserService.deleteAccount).not.toHaveBeenCalled()
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = { userId: 'user-id-123', body: { password: 'senha' } }
            mockUserService.deleteAccount.mockRejectedValueOnce({ statusCode: 500, message: 'Internal server error' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Internal server error' })
        })
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = { userId: 'user-id-123', body: { password: 'senha' } }
            const err = new Error('Generic error')
            mockUserService.deleteAccount.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Erro interno do servidor' })
        })
    })
})
