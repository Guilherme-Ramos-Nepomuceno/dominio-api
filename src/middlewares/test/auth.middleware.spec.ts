import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthMiddleware } from '../auth.middleware'
import { AuthService } from '../../services/auth.service'
import { IFamilyAccessUseCase } from '../../types/usecases/family-access.usecase'

describe('AuthMiddleware', () => {
    let mockAuthService: Pick<AuthService, 'validateToken'>
    let mockFamilyAccessService: IFamilyAccessUseCase
    let mockUserRepository: { findById: ReturnType<typeof vi.fn> }
    let sut: AuthMiddleware

    beforeEach(() => {
        mockAuthService = { validateToken: vi.fn() }
        mockFamilyAccessService = {
            canRead: vi.fn(),
            canWrite: vi.fn(),
            assertCanRead: vi.fn(),
            assertCanWrite: vi.fn(),
        }

        // Por padrão, a sessão do token está em dia (versão 0, como no token).
        mockUserRepository = { findById: vi.fn().mockResolvedValue({ id: 'user-1', tokenVersion: 0 }) }

        sut = new AuthMiddleware(mockAuthService as AuthService, mockFamilyAccessService, mockUserRepository as any)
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
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1', tokenVersion: 0 })

        const result = await sut.handle({ accessToken: 'Bearer good-token' })

        expect(result).toEqual({ userId: 'user-1', baseUserId: 'user-1' })
        expect(mockFamilyAccessService.canWrite).not.toHaveBeenCalled()
    })

    it('switches to the couple account when authorized', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1', tokenVersion: 0 })
        vi.mocked(mockFamilyAccessService.canWrite).mockResolvedValueOnce(true)

        const result = await sut.handle({ accessToken: 'Bearer good-token', 'x-account-id': 'couple-1' })

        expect(mockFamilyAccessService.canWrite).toHaveBeenCalledWith('user-1', 'couple-1')
        expect(result).toEqual({ userId: 'couple-1', baseUserId: 'user-1' })
    })

    it('denies switching to an unauthorized account', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1', tokenVersion: 0 })
        vi.mocked(mockFamilyAccessService.canWrite).mockResolvedValueOnce(false)

        const result = await sut.handle({ accessToken: 'Bearer good-token', 'x-account-id': 'someone-elses-id' })

        expect(result).toEqual({ error: 'Acesso negado à conta selecionada' })
    })

    it('recusa token de sessão revogada (Sair de todos os aparelhos)', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1', tokenVersion: 0 })
        mockUserRepository.findById.mockResolvedValueOnce({ id: 'user-1', tokenVersion: 1 })

        const result = await sut.handle({ accessToken: 'Bearer old-token' })

        expect(result).toEqual({ error: 'Sessão encerrada. Entre de novo.' })
    })

    it('recusa token de conta excluída', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1', tokenVersion: 0 })
        mockUserRepository.findById.mockResolvedValueOnce(null)

        const result = await sut.handle({ accessToken: 'Bearer token' })

        expect(result).toEqual({ error: 'Sessão encerrada. Entre de novo.' })
    })

    it('leva adiante que a conta é demo (para o noDemo das rotas bloqueadas)', async () => {
        vi.mocked(mockAuthService.validateToken).mockReturnValueOnce({ userId: 'user-1', tokenVersion: 0 })
        mockUserRepository.findById.mockResolvedValueOnce({ id: 'user-1', tokenVersion: 0, isDemo: true })

        const result = await sut.handle({ accessToken: 'Bearer token' })

        expect(result).toEqual({ userId: 'user-1', baseUserId: 'user-1', isDemo: true })
    })
})
