import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthMiddleware } from '../auth.middleware'
import { AuthService } from '../../services/auth.service'
import { IFamilyAccessUseCase } from '../../types/usecases/family-access.usecase'

describe('AuthMiddleware', () => {
    let mockAuthService: Pick<AuthService, 'validateToken'>
    let mockFamilyAccessService: IFamilyAccessUseCase
    let sut: AuthMiddleware

    beforeEach(() => {
        mockAuthService = { validateToken: vi.fn() }
        mockFamilyAccessService = {
            canRead: vi.fn(),
            canWrite: vi.fn(),
            assertCanRead: vi.fn(),
            assertCanWrite: vi.fn(),
        }

        sut = new AuthMiddleware(mockAuthService as AuthService, mockFamilyAccessService)
    })

    it('returns an error when no token is provided', async () => {
        const result = await sut.handle({})

        expect(result).toEqual({ error: 'Token não fornecido' })
    })

    it('returns an error when the token is invalid', async () => {
        vi.mocked(mockAuthService.validateToken).mockImplementationOnce(() => {
            throw new Error('invalid')
        })

        const result = await sut.handle({ accessToken: 'Bearer bad-token' })

        expect(result).toEqual({ error: 'Token inválido ou expirado' })
    })

    it('returns the base userId when no X-Account-Id header is sent', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1' })

        const result = await sut.handle({ accessToken: 'Bearer good-token' })

        expect(result).toEqual({ userId: 'user-1', baseUserId: 'user-1' })
        expect(mockFamilyAccessService.canWrite).not.toHaveBeenCalled()
    })

    it('switches to the couple account when authorized', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1' })
        vi.mocked(mockFamilyAccessService.canWrite).mockResolvedValueOnce(true)

        const result = await sut.handle({ accessToken: 'Bearer good-token', 'x-account-id': 'couple-1' })

        expect(mockFamilyAccessService.canWrite).toHaveBeenCalledWith('user-1', 'couple-1')
        expect(result).toEqual({ userId: 'couple-1', baseUserId: 'user-1' })
    })

    it('denies switching to an unauthorized account', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1' })
        vi.mocked(mockFamilyAccessService.canWrite).mockResolvedValueOnce(false)

        const result = await sut.handle({ accessToken: 'Bearer good-token', 'x-account-id': 'someone-elses-id' })

        expect(result).toEqual({ error: 'Acesso negado à conta selecionada' })
    })
})
