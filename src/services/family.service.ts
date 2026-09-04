import { injectable, inject } from 'tsyringe'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { User } from '@prisma/client'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import {
    IFamilyUseCase,
    FamilyInviteResponse,
    FamilyMemberResponse,
    FamilyOverviewResponse,
} from '../types/usecases/family.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'

const INVITE_TTL_DAYS = 7

function toMember(user: User): FamilyMemberResponse {
    return { id: user.id, name: user.name, email: user.email, accountType: user.accountType }
}

@injectable()
export class FamilyService implements IFamilyUseCase {
    constructor(
        @inject(TOKENS.FamilyRepository)
        private familyRepository: IFamilyRepository,
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository
    ) { }

    async createInvite(requesterId: string): Promise<FamilyInviteResponse> {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)
        if (requester.accountType === 'COUPLE') throw new AppError('Conta do casal não pode criar convites', 403)

        let familyId = requester.familyId

        if (familyId) {
            const memberCount = await this.familyRepository.countPersonalMembers(familyId)
            if (memberCount >= 2) throw new AppError('Sua família já está completa', 409)

            const existingInvite = await this.familyRepository.findPendingInviteByFamilyId(familyId)
            if (existingInvite && existingInvite.expiresAt > new Date()) {
                return { token: existingInvite.token, expiresAt: existingInvite.expiresAt }
            }
        } else {
            const family = await this.familyRepository.createFamily({
                name: `Família de ${requester.name || requester.email}`,
            })
            familyId = family.id
            await this.userRepository.update(requester.id, { family: { connect: { id: familyId } } })
        }

        const token = crypto.randomBytes(24).toString('hex')
        const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)

        const invite = await this.familyRepository.createInvite({
            token,
            expiresAt,
            family: { connect: { id: familyId } },
            createdBy: { connect: { id: requester.id } },
        })

        return { token: invite.token, expiresAt: invite.expiresAt }
    }

    async acceptInvite(requesterId: string, token: string): Promise<FamilyOverviewResponse> {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)
        if (requester.accountType === 'COUPLE') throw new AppError('Conta do casal não pode aceitar convites', 403)
        if (requester.familyId) throw new AppError('Você já pertence a uma família', 409)

        const invite = await this.familyRepository.findInviteByToken(token)
        if (!invite) throw new AppError('Convite não encontrado', 404)
        if (invite.createdById === requesterId) throw new AppError('Você não pode aceitar seu próprio convite', 400)

        if (invite.status === 'ACCEPTED' || invite.status === 'REVOKED') {
            throw new AppError('Convite já utilizado ou inválido', 409)
        }

        if (invite.status === 'EXPIRED' || invite.expiresAt < new Date()) {
            if (invite.status !== 'EXPIRED') {
                await this.familyRepository.updateInvite(invite.id, { status: 'EXPIRED' })
            }
            throw new AppError('Convite expirado', 410)
        }

        const memberCount = await this.familyRepository.countPersonalMembers(invite.familyId)
        if (memberCount >= 2) throw new AppError('Esta família já está completa', 409)

        await this.userRepository.update(requesterId, { family: { connect: { id: invite.familyId } } })
        await this.familyRepository.updateInvite(invite.id, {
            status: 'ACCEPTED',
            acceptedBy: { connect: { id: requesterId } },
        })

        return this.listFamily(requesterId)
    }

    async createCoupleAccount(requesterId: string): Promise<FamilyMemberResponse> {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)
        if (requester.accountType === 'COUPLE') throw new AppError('Conta do casal não pode criar outra conta do casal', 403)
        if (!requester.familyId) throw new AppError('Você precisa estar em uma família para criar a conta do casal', 400)

        const memberCount = await this.familyRepository.countPersonalMembers(requester.familyId)
        if (memberCount < 2) {
            throw new AppError('É necessário que as duas pessoas estejam na família para criar a conta do casal', 400)
        }

        const existingCouple = await this.familyRepository.findCoupleAccount(requester.familyId)
        if (existingCouple) throw new AppError('A conta do casal já existe', 409)

        const family = await this.familyRepository.findFamilyById(requester.familyId)
        const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)

        const coupleUser = await this.userRepository.create({
            email: `couple-${requester.familyId}@internal.dominio.app`,
            name: family ? `Conta do Casal — ${family.name}` : 'Conta do Casal',
            passwordHash,
            accountType: 'COUPLE',
            family: { connect: { id: requester.familyId } },
        })

        // Ver comentário equivalente em auth.service.ts — mesma carteira default,
        // criada aqui uma única vez (a conta do casal só é criada uma vez).
        await this.cardRepository.create({
            userId: coupleUser.id,
            name: 'Dinheiro',
            bankName: 'cash',
            lastDigits: '0000',
            hasCredit: false,
            hasDebit: true,
            kind: 'CHECKING',
            color: '#22c55e',
        })

        return toMember(coupleUser)
    }

    async listFamily(requesterId: string): Promise<FamilyOverviewResponse> {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)

        if (!requester.familyId) {
            return { family: null, members: [], pendingInvite: null }
        }

        const family = await this.familyRepository.findFamilyById(requester.familyId)
        if (!family) return { family: null, members: [], pendingInvite: null }

        const pendingInvite = await this.familyRepository.findPendingInviteByFamilyId(requester.familyId)
        const isPendingValid = !!pendingInvite && pendingInvite.expiresAt > new Date()

        return {
            family: { id: family.id, name: family.name },
            members: family.users.map(toMember),
            pendingInvite: isPendingValid ? { expiresAt: pendingInvite!.expiresAt } : null,
        }
    }
}
