import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import {
    ListFamilyController,
    CreateInviteController,
    AcceptInviteController,
    CreateCoupleAccountController,
    LeaveFamilyController,
} from '../family.controller'
import { IFamilyUseCase } from '../../types/usecases/family.usecase'
import { HttpRequest } from '../../presentation/protocols'
import { AppError } from '../../errors/AppError'

describe('Family Controllers', () => {
    let mockFamilyService: Mocked<IFamilyUseCase>

    beforeEach(() => {
        mockFamilyService = {
            createInvite: vi.fn(),
            acceptInvite: vi.fn(),
            createCoupleAccount: vi.fn(),
            listFamily: vi.fn(),
            leaveFamily: vi.fn(),
        } as unknown as Mocked<IFamilyUseCase>
    })

    describe('ListFamilyController', () => {
        it('returns 200 with the family overview', async () => {
            const sut = new ListFamilyController(mockFamilyService)
            mockFamilyService.listFamily.mockResolvedValueOnce({ family: null, members: [], pendingInvite: null })

            const response = await sut.handle({ userId: 'user-1' })

            expect(response.statusCode).toBe(200)
            expect(mockFamilyService.listFamily).toHaveBeenCalledWith('user-1')
        })
    })

    describe('CreateInviteController', () => {
        it('returns 201 with the invite on success', async () => {
            const sut = new CreateInviteController(mockFamilyService)
            mockFamilyService.createInvite.mockResolvedValueOnce({ token: 'abc', expiresAt: new Date() })

            const response = await sut.handle({ userId: 'user-1' })

            expect(response.statusCode).toBe(201)
        })

        it('propagates the service error status code', async () => {
            const sut = new CreateInviteController(mockFamilyService)
            mockFamilyService.createInvite.mockRejectedValueOnce(new AppError('Sua família já está completa', 409))

            const response = await sut.handle({ userId: 'user-1' })

            expect(response.statusCode).toBe(409)
        })
    })

    describe('AcceptInviteController', () => {
        it('returns 400 when no token param is present', async () => {
            const sut = new AcceptInviteController(mockFamilyService)

            const response = await sut.handle({ userId: 'user-1', params: {} } as HttpRequest)

            expect(response.statusCode).toBe(400)
            expect(mockFamilyService.acceptInvite).not.toHaveBeenCalled()
        })

        it('accepts the invite using the token route param', async () => {
            const sut = new AcceptInviteController(mockFamilyService)
            mockFamilyService.acceptInvite.mockResolvedValueOnce({ family: { id: 'family-1', name: 'F' }, members: [], pendingInvite: null })

            const response = await sut.handle({ userId: 'user-2', params: { token: 'tok-1' } } as HttpRequest)

            expect(response.statusCode).toBe(200)
            expect(mockFamilyService.acceptInvite).toHaveBeenCalledWith('user-2', 'tok-1')
        })
    })

    describe('CreateCoupleAccountController', () => {
        it('returns 201 with the couple account on success', async () => {
            const sut = new CreateCoupleAccountController(mockFamilyService)
            mockFamilyService.createCoupleAccount.mockResolvedValueOnce({
                id: 'couple-1',
                name: 'Conta do Casal',
                email: 'couple@internal.dominio.app',
                accountType: 'COUPLE',
            })

            const response = await sut.handle({ userId: 'user-1' })

            expect(response.statusCode).toBe(201)
        })

        it('propagates the service error status code', async () => {
            const sut = new CreateCoupleAccountController(mockFamilyService)
            mockFamilyService.createCoupleAccount.mockRejectedValueOnce(new AppError('A conta do casal já existe', 409))

            const response = await sut.handle({ userId: 'user-1' })

            expect(response.statusCode).toBe(409)
        })
    })

    describe('LeaveFamilyController', () => {
        it('tira do casal quem fez login, mesmo com a conta do casal ativa', async () => {
            const sut = new LeaveFamilyController(mockFamilyService)
            mockFamilyService.leaveFamily.mockResolvedValueOnce(undefined)

            const response = await sut.handle({ userId: 'couple-1', baseUserId: 'user-1' } as HttpRequest)

            expect(response.statusCode).toBe(204)
            expect(mockFamilyService.leaveFamily).toHaveBeenCalledWith('user-1')
        })

        it('devolve o erro do serviço', async () => {
            const sut = new LeaveFamilyController(mockFamilyService)
            mockFamilyService.leaveFamily.mockRejectedValueOnce(new AppError('Você ainda não faz parte de uma família', 400))

            const response = await sut.handle({ userId: 'user-1', baseUserId: 'user-1' } as HttpRequest)

            expect(response.statusCode).toBe(400)
        })
    })
})
