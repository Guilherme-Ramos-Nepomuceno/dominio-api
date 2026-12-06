import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { FamilyService } from '../family.service'
import { IFamilyRepository } from '../../types/protocols/family-repository.protocol'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { ICardRepository } from '../../types/protocols/card-repository.protocol'
import { AppError } from '../../errors/AppError'
import { User, Family, FamilyInvite } from '@prisma/client'

const mockDate = new Date()
const future = new Date(Date.now() + 1000 * 60 * 60 * 24)
const past = new Date(Date.now() - 1000 * 60 * 60 * 24)

function makeUser(overrides: Partial<User> = {}): User {
    return {
        id: 'user-1',
        email: 'user1@example.com',
        passwordHash: 'hash',
        name: 'User One',
        createdAt: mockDate,
        updatedAt: mockDate,
        accountType: 'PERSONAL',
        familyId: null,
        ...overrides,
    }
}

function makeFamily(overrides: Partial<Family> = {}): Family {
    return { id: 'family-1', name: 'Família de User One', coupleSplitMode: 'TOGETHER', createdAt: mockDate, ...overrides }
}

function makeInvite(overrides: Partial<FamilyInvite> = {}): FamilyInvite {
    return {
        id: 'invite-1',
        familyId: 'family-1',
        token: 'token-abc',
        status: 'PENDING',
        expiresAt: future,
        createdById: 'user-1',
        acceptedById: null,
        createdAt: mockDate,
        ...overrides,
    }
}

describe('FamilyService', () => {
    let mockFamilyRepository: Mocked<IFamilyRepository>
    let mockUserRepository: Mocked<IUserRepository>
    let mockCardRepository: Mocked<ICardRepository>
    let mockCategoryGroupService: { createDefaultCategories: ReturnType<typeof vi.fn> }
    let sut: FamilyService

    beforeEach(() => {
        mockFamilyRepository = {
            createFamily: vi.fn(),
            findFamilyById: vi.fn(),
            updateFamily: vi.fn(),
            listSettlements: vi.fn(),
            createSettlement: vi.fn(),
            countPersonalMembers: vi.fn(),
            findCoupleAccount: vi.fn(),
            createInvite: vi.fn(),
            findPendingInviteByFamilyId: vi.fn(),
            findInviteByToken: vi.fn(),
            updateInvite: vi.fn(),
            joinFamilyByInvite: vi.fn().mockResolvedValue('OK'),
            leaveFamily: vi.fn().mockResolvedValue('OK'),
        }

        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            deleteAccount: vi.fn(),
        }

        mockCardRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockCategoryGroupService = { createDefaultCategories: vi.fn().mockResolvedValue(undefined) }
        sut = new FamilyService(mockFamilyRepository, mockUserRepository, mockCardRepository, mockCategoryGroupService as any)
    })

    describe('createInvite', () => {
        it('throws if requester does not exist', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.createInvite('user-1')).rejects.toThrow(new AppError('Usuário não encontrado', 404))
        })

        it('throws if requester is a couple account', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ accountType: 'COUPLE' }))

            await expect(sut.createInvite('user-1')).rejects.toThrow(
                new AppError('Conta do casal não pode criar convites', 403)
            )
        })

        it('creates a new family and invite when requester has none yet', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: null }))
            mockFamilyRepository.createFamily.mockResolvedValueOnce(makeFamily())
            mockFamilyRepository.createInvite.mockResolvedValueOnce(makeInvite())

            const result = await sut.createInvite('user-1')

            expect(mockFamilyRepository.createFamily).toHaveBeenCalled()
            expect(mockUserRepository.update).toHaveBeenCalledWith('user-1', { family: { connect: { id: 'family-1' } } })
            expect(result.token).toBe('token-abc')
        })

        it('throws 409 when family already has 2 personal members', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(2)

            await expect(sut.createInvite('user-1')).rejects.toThrow(new AppError('Sua família já está completa', 409))
        })

        it('reuses an existing valid pending invite instead of creating a new one', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(1)
            mockFamilyRepository.findPendingInviteByFamilyId.mockResolvedValueOnce(makeInvite({ token: 'existing-token' }))

            const result = await sut.createInvite('user-1')

            expect(result.token).toBe('existing-token')
            expect(mockFamilyRepository.createInvite).not.toHaveBeenCalled()
        })

        it('creates a fresh invite when the existing pending one has expired', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(1)
            mockFamilyRepository.findPendingInviteByFamilyId.mockResolvedValueOnce(makeInvite({ expiresAt: past }))
            mockFamilyRepository.createInvite.mockResolvedValueOnce(makeInvite({ token: 'new-token' }))

            const result = await sut.createInvite('user-1')

            expect(result.token).toBe('new-token')
        })
    })

    describe('acceptInvite', () => {
        it('throws if requester already belongs to a family', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2', familyId: 'family-1' }))

            await expect(sut.acceptInvite('user-2', 'token-abc')).rejects.toThrow(
                new AppError('Você já pertence a uma família', 409)
            )
        })

        it('throws if invite does not exist', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(null)

            await expect(sut.acceptInvite('user-2', 'bad-token')).rejects.toThrow(new AppError('Convite não encontrado', 404))
        })

        it('throws if the requester created the invite themselves', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-1' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(makeInvite({ createdById: 'user-1' }))

            await expect(sut.acceptInvite('user-1', 'token-abc')).rejects.toThrow(
                new AppError('Você não pode aceitar seu próprio convite', 400)
            )
        })

        it('throws if invite was already accepted', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(makeInvite({ status: 'ACCEPTED' }))

            await expect(sut.acceptInvite('user-2', 'token-abc')).rejects.toThrow(
                new AppError('Convite já utilizado ou inválido', 409)
            )
        })

        it('marks the invite EXPIRED and throws when past expiresAt', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(makeInvite({ expiresAt: past }))

            await expect(sut.acceptInvite('user-2', 'token-abc')).rejects.toThrow(new AppError('Convite expirado', 410))
            expect(mockFamilyRepository.updateInvite).toHaveBeenCalledWith('invite-1', { status: 'EXPIRED' })
        })

        it('throws if the family is already full', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(makeInvite())
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(2)

            await expect(sut.acceptInvite('user-2', 'token-abc')).rejects.toThrow(
                new AppError('Esta família já está completa', 409)
            )
        })

        it('links the user to the family and marks the invite as accepted', async () => {
            mockUserRepository.findById
                .mockResolvedValueOnce(makeUser({ id: 'user-2' }))
                .mockResolvedValueOnce(makeUser({ id: 'user-2', familyId: 'family-1' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(makeInvite())
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(1)
            mockFamilyRepository.findFamilyById.mockResolvedValueOnce({ ...makeFamily(), users: [makeUser({ id: 'user-2', familyId: 'family-1' })] })
            mockFamilyRepository.findPendingInviteByFamilyId.mockResolvedValueOnce(null)

            const result = await sut.acceptInvite('user-2', 'token-abc')

            expect(mockFamilyRepository.joinFamilyByInvite).toHaveBeenCalledWith('invite-1', 'family-1', 'user-2')
            expect(result.family?.id).toBe('family-1')
        })

        it.each([
            ['INVITE_USED', 'Convite já utilizado ou inválido'],
            ['FAMILY_FULL', 'Esta família já está completa'],
            ['ALREADY_IN_FAMILY', 'Você já pertence a uma família'],
            ['CONFLICT', 'Outro aceite estava em andamento — tente de novo'],
        ])('rejects with 409 when the atomic join returns %s (concurrent accept)', async (outcome, message) => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ id: 'user-2' }))
            mockFamilyRepository.findInviteByToken.mockResolvedValueOnce(makeInvite())
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(1)
            mockFamilyRepository.joinFamilyByInvite.mockResolvedValueOnce(outcome)

            await expect(sut.acceptInvite('user-2', 'token-abc')).rejects.toThrow(new AppError(message, 409))
        })
    })

    describe('createCoupleAccount', () => {
        it('throws if requester has no family', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: null }))

            await expect(sut.createCoupleAccount('user-1')).rejects.toThrow(
                new AppError('Você precisa estar em uma família para criar a conta do casal', 400)
            )
        })

        it('throws if the family does not have 2 personal members yet', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(1)

            await expect(sut.createCoupleAccount('user-1')).rejects.toThrow(
                new AppError('É necessário que as duas pessoas estejam na família para criar a conta do casal', 400)
            )
        })

        it('throws if a couple account already exists', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(2)
            mockFamilyRepository.findCoupleAccount.mockResolvedValueOnce(makeUser({ id: 'couple-1', accountType: 'COUPLE' }))

            await expect(sut.createCoupleAccount('user-1')).rejects.toThrow(new AppError('A conta do casal já existe', 409))
        })

        it('creates the couple account when everything checks out', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.countPersonalMembers.mockResolvedValueOnce(2)
            mockFamilyRepository.findCoupleAccount.mockResolvedValueOnce(null)
            mockFamilyRepository.findFamilyById.mockResolvedValueOnce({ ...makeFamily(), users: [] })
            mockUserRepository.create.mockResolvedValueOnce(makeUser({ id: 'couple-1', accountType: 'COUPLE', familyId: 'family-1' }))

            const result = await sut.createCoupleAccount('user-1')

            expect(result.accountType).toBe('COUPLE')
            expect(mockUserRepository.create).toHaveBeenCalledWith(
                expect.objectContaining({ accountType: 'COUPLE', family: { connect: { id: 'family-1' } } })
            )
            expect(mockCardRepository.create).toHaveBeenCalledWith(expect.objectContaining({
                userId: 'couple-1',
                name: 'Dinheiro',
                hasCredit: false,
                hasDebit: true,
            }))
            // As categorias da conta do casal vêm do backend, não do front (ADR-023).
            expect(mockCategoryGroupService.createDefaultCategories).toHaveBeenCalledWith('couple-1')
        })
    })

    describe('listFamily', () => {
        it('returns an empty overview when requester has no family', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: null }))

            const result = await sut.listFamily('user-1')

            expect(result).toEqual({ family: null, members: [], pendingInvite: null })
        })

        it('returns family members and a valid pending invite', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.findFamilyById.mockResolvedValueOnce({
                ...makeFamily(),
                users: [makeUser(), makeUser({ id: 'user-2' })],
            })
            mockFamilyRepository.findPendingInviteByFamilyId.mockResolvedValueOnce(makeInvite())

            const result = await sut.listFamily('user-1')

            expect(result.family?.id).toBe('family-1')
            expect(result.members).toHaveLength(2)
            expect(result.pendingInvite).toEqual({ expiresAt: future })
        })
    })

    describe('leaveFamily', () => {
        it('sai da família de quem fez login', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1' }))

            await sut.leaveFamily('user-1')

            expect(mockFamilyRepository.leaveFamily).toHaveBeenCalledWith('user-1')
        })

        it('a conta do casal não sai do casal', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ accountType: 'COUPLE', familyId: 'family-1' }))

            await expect(sut.leaveFamily('couple-1')).rejects.toThrow(new AppError('Só os membros podem sair do casal', 403))
            expect(mockFamilyRepository.leaveFamily).not.toHaveBeenCalled()
        })

        it('quem não está em família recebe 400', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser())
            mockFamilyRepository.leaveFamily.mockResolvedValueOnce('NOT_IN_FAMILY')

            await expect(sut.leaveFamily('user-1')).rejects.toThrow(new AppError('Você ainda não faz parte de uma família', 400))
        })
    })

    describe('updateSettings', () => {
        it('saves the split mode for the whole family', async () => {
            mockUserRepository.findById.mockResolvedValue(makeUser({ familyId: 'family-1' }))
            mockFamilyRepository.findFamilyById.mockResolvedValue({ ...makeFamily({ coupleSplitMode: 'HALF' }), users: [makeUser()] })
            mockFamilyRepository.findPendingInviteByFamilyId.mockResolvedValue(null)

            const result = await sut.updateSettings('user-1', { coupleSplitMode: 'HALF' })

            expect(mockFamilyRepository.updateFamily).toHaveBeenCalledWith('family-1', { coupleSplitMode: 'HALF' })
            expect(result.family?.coupleSplitMode).toBe('HALF')
        })

        it('refuses the couple account itself', async () => {
            mockUserRepository.findById.mockResolvedValueOnce(makeUser({ familyId: 'family-1', accountType: 'COUPLE' }))

            await expect(sut.updateSettings('user-1', { coupleSplitMode: 'HALF' })).rejects.toThrow(AppError)
            expect(mockFamilyRepository.updateFamily).not.toHaveBeenCalled()
        })
    })

    describe('createSettlement', () => {
        const members = [makeUser({ id: 'ana', familyId: 'family-1' }), makeUser({ id: 'bia', familyId: 'family-1' }), makeUser({ id: 'casal', familyId: 'family-1', accountType: 'COUPLE' })]

        beforeEach(() => {
            mockUserRepository.findById.mockResolvedValue(makeUser({ id: 'ana', familyId: 'family-1' }))
            mockFamilyRepository.findFamilyById.mockResolvedValue({ ...makeFamily(), users: members })
        })

        it('registers a settlement between the two members', async () => {
            mockFamilyRepository.createSettlement.mockResolvedValueOnce({
                id: 's1', familyId: 'family-1', month: '2026-11', fromUserId: 'bia', toUserId: 'ana',
                amount: 580 as any, createdById: 'ana', createdAt: mockDate,
            })

            const result = await sut.createSettlement('ana', { month: '2026-11', fromUserId: 'bia', toUserId: 'ana', amount: 580 })

            expect(mockFamilyRepository.createSettlement).toHaveBeenCalledWith(expect.objectContaining({ familyId: 'family-1', amount: 580, createdById: 'ana' }))
            expect(result.amount).toBe(580)
        })

        it('refuses the couple account or the same person on both sides', async () => {
            await expect(sut.createSettlement('ana', { month: '2026-11', fromUserId: 'casal', toUserId: 'ana', amount: 10 })).rejects.toThrow(AppError)
            await expect(sut.createSettlement('ana', { month: '2026-11', fromUserId: 'ana', toUserId: 'ana', amount: 10 })).rejects.toThrow(AppError)
            expect(mockFamilyRepository.createSettlement).not.toHaveBeenCalled()
        })
    })
})
