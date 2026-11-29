import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { IAuthUseCase } from '../../types/usecases/auth.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { ValidationException } from '../../types/validation-exception'
import { RegisterController, LoginController } from '../auth.controller'
import { AuthResponse } from '../../types/usecases/auth.usecase'

const mockAuthResponse: AuthResponse = {
    token: 'any_token',
    user: {
        id: 'user-id-123',
        email: 'test@example.com',
        name: 'Test User'
    }
}

describe('Auth Controllers', () => {
    let mockAuthService: Mocked<IAuthUseCase>

    beforeEach(() => {
        mockAuthService = {
            register: vi.fn(),
            login: vi.fn(),
        } as unknown as Mocked<IAuthUseCase>
    })

    describe('RegisterController', () => {
        it('recusa o cadastro sem o aceite dos termos', async () => {
            const sut = new RegisterController(mockAuthService)
            const request: HttpRequest = { body: { name: 'Test User', email: 'test@example.com', password: 'password123' } }

            await expect(sut.handle(request)).rejects.toBeInstanceOf(ValidationException)
            expect(mockAuthService.register).not.toHaveBeenCalled()
        })

        let sut: RegisterController

        beforeEach(() => {
            sut = new RegisterController(mockAuthService)
        })

        it('should return 201 on success', async () => {
            const request: HttpRequest = {
                body: { name: 'Test User', email: 'test@example.com', password: 'password123', acceptTerms: true }
            }
            mockAuthService.register.mockResolvedValueOnce(mockAuthResponse)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(201)
            expect(response.body).toHaveProperty('token')
            expect(mockAuthService.register).toHaveBeenCalledWith('test@example.com', 'password123', 'Test User')
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = {
                body: { email: 'invalid_email' }
            }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
            expect(mockAuthService.register).not.toHaveBeenCalled()
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                body: { name: 'Test User', email: 'test@example.com', password: 'password123', acceptTerms: true }
            }
            mockAuthService.register.mockRejectedValueOnce({ statusCode: 400, message: 'Email already exists' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(400)
            expect(response.body).toEqual({ message: 'Email already exists' })
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                body: { name: 'Test User', email: 'test@example.com', password: 'password123', acceptTerms: true }
            }
            const err = new Error('Database connection failed')
            mockAuthService.register.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Erro interno do servidor' })
        })
    })

    describe('LoginController', () => {
        let sut: LoginController

        beforeEach(() => {
            sut = new LoginController(mockAuthService)
        })

        it('should return 200 on success', async () => {
            const request: HttpRequest = {
                body: { email: 'test@example.com', password: 'password123' }
            }
            mockAuthService.login.mockResolvedValueOnce(mockAuthResponse)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(200)
            expect(response.body).toHaveProperty('token')
            expect(mockAuthService.login).toHaveBeenCalledWith('test@example.com', 'password123')
        })

        it('should throw ValidationException on invalid body', async () => {
            const request: HttpRequest = {
                body: { email: 'invalid_email' }
            }

            await expect(sut.handle(request)).rejects.toThrow(ValidationException)
            expect(mockAuthService.login).not.toHaveBeenCalled()
        })

        it('should return service error status code if provided', async () => {
            const request: HttpRequest = {
                body: { email: 'test@example.com', password: 'password123' }
            }
            mockAuthService.login.mockRejectedValueOnce({ statusCode: 401, message: 'Invalid credentials' })

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(401)
            expect(response.body).toEqual({ message: 'Invalid credentials' })
        })

        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = {
                body: { email: 'test@example.com', password: 'password123' }
            }
            const err = new Error('Database connection failed')
            mockAuthService.login.mockRejectedValueOnce(err)

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual({ message: 'Erro interno do servidor' })
        })
    })
})
