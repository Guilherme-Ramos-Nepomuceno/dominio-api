import { injectable, inject } from 'tsyringe'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { User, CoupleSettlement } from '@prisma/client'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { ICategoryGroupUseCase } from '../types/usecases/category-group.usecase'
import {
    IFamilyUseCase,
    FamilyInviteResponse,
    FamilyMemberResponse,
    FamilyOverviewResponse,
    CoupleSplitMode,
    CoupleSettlementResponse,
} from '../types/usecases/family.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'

const INVITE_TTL_DAYS = 7

const SPLIT_MODES: CoupleSplitMode[] = ['TOGETHER', 'PROPORTIONAL', 'HALF']
const toSplitMode = (value: string | null | undefined): CoupleSplitMode =>
    SPLIT_MODES.includes(value as CoupleSplitMode) ? (value as CoupleSplitMode) : 'TOGETHER'

function toSettlement(s: CoupleSettlement): CoupleSettlementResponse {
    return {
        id: s.id,
        month: s.month,
        fromUserId: s.fromUserId,
        toUserId: s.toUserId,
        amount: Number(s.amount),
        createdById: s.createdById,
        createdAt: s.createdAt,
    }
}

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
        private cardRepository: ICardRepository,
        @inject(TOKENS.CategoryGroupService)
        private categoryGroupService: ICategoryGroupUseCase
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

        // As checagens acima dão a mensagem certa no caso comum; a gravação
        // repete as três de forma atômica pra aceites simultâneos.
        const joined = await this.familyRepository.joinFamilyByInvite(invite.id, invite.familyId, requesterId)
        if (joined === 'INVITE_USED') throw new AppError('Convite já utilizado ou inválido', 409)
        if (joined === 'FAMILY_FULL') throw new AppError('Esta família já está completa', 409)
        if (joined === 'ALREADY_IN_FAMILY') throw new AppError('Você já pertence a uma família', 409)
        if (joined === 'CONFLICT') throw new AppError('Outro aceite estava em andamento — tente de novo', 409)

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
        // Antes o front criava as categorias da conta do casal na primeira tela
        // que as pedia, com uma lista própria (ADR-023).
        await this.categoryGroupService.createDefaultCategories(coupleUser.id)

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
            family: { id: family.id, name: family.name, coupleSplitMode: toSplitMode(family.coupleSplitMode) },
            members: family.users.map(toMember),
            pendingInvite: isPendingValid ? { expiresAt: pendingInvite!.expiresAt } : null,
        }
    }

    // PRD-002, seção 5.5: quem sai deixa de ver e de ser visto na hora. A conta
    // do casal fica com quem fica; sem ninguém, ela e a família são apagadas.
    async leaveFamily(requesterId: string): Promise<void> {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)
        if (requester.accountType !== 'PERSONAL') throw new AppError('Só os membros podem sair do casal', 403)

        const result = await this.familyRepository.leaveFamily(requesterId)
        if (result === 'NOT_IN_FAMILY') throw new AppError('Você ainda não faz parte de uma família', 400)
    }

    // Qualquer membro pessoal da família pode trocar o modo (vale para os dois).
    async updateSettings(requesterId: string, settings: { coupleSplitMode: CoupleSplitMode }): Promise<FamilyOverviewResponse> {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)
        if (!requester.familyId) throw new AppError('Você ainda não faz parte de uma família', 400)
        if (requester.accountType !== 'PERSONAL') throw new AppError('Só os membros podem mudar a divisão do casal', 403)

        await this.familyRepository.updateFamily(requester.familyId, { coupleSplitMode: toSplitMode(settings.coupleSplitMode) })
        return this.listFamily(requesterId)
    }

    // Família do requisitante com os membros — base dos acertos (a conta do
    // casal também pode ler e registrar, porque é dela que o acerto é visto).
    private async requireFamily(requesterId: string) {
        const requester = await this.userRepository.findById(requesterId)
        if (!requester) throw new AppError('Usuário não encontrado', 404)
        if (!requester.familyId) throw new AppError('Você ainda não faz parte de uma família', 400)
        const family = await this.familyRepository.findFamilyById(requester.familyId)
        if (!family) throw new AppError('Família não encontrada', 404)
        return family
    }

    async listSettlements(requesterId: string, month: string): Promise<CoupleSettlementResponse[]> {
        const family = await this.requireFamily(requesterId)
        const rows = await this.familyRepository.listSettlements(family.id, month)
        return rows.map(toSettlement)
    }

    async createSettlement(
        requesterId: string,
        data: { month: string; fromUserId: string; toUserId: string; amount: number },
    ): Promise<CoupleSettlementResponse> {
        const family = await this.requireFamily(requesterId)
        const personalIds = family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
        if (!personalIds.includes(data.fromUserId) || !personalIds.includes(data.toUserId) || data.fromUserId === data.toUserId) {
            throw new AppError('O acerto é entre os dois membros da família', 400)
        }
        const created = await this.familyRepository.createSettlement({
            familyId: family.id,
            month: data.month,
            fromUserId: data.fromUserId,
            toUserId: data.toUserId,
            amount: data.amount,
            createdById: requesterId,
        })
        return toSettlement(created)
    }
}
