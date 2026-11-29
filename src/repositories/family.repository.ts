import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IFamilyRepository, JoinFamilyResult } from '../types/protocols/family-repository.protocol'

// Tira a pessoa da família dentro de uma transação já aberta. Quem sai deixa
// de ver e de ser vista na hora, e os convites pendentes que ela criou caem.
// Se não sobra nenhum membro pessoal, a conta do casal (com todos os dados
// compartilhados) e a própria família são apagadas: dado do casal não fica
// órfão no banco. Sobrando alguém, a conta do casal fica com essa pessoa.
export async function leaveFamilyInTx(tx: Prisma.TransactionClient, userId: string): Promise<'OK' | 'NOT_IN_FAMILY'> {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { familyId: true } })
    const familyId = user?.familyId
    if (!familyId) return 'NOT_IN_FAMILY'

    await tx.familyInvite.deleteMany({ where: { familyId, createdById: userId, status: 'PENDING' } })
    await tx.user.update({ where: { id: userId }, data: { familyId: null } })

    const remaining = await tx.user.count({ where: { familyId, accountType: 'PERSONAL' } })
    if (remaining === 0) {
        await tx.user.deleteMany({ where: { familyId, accountType: 'COUPLE' } })
        await tx.family.delete({ where: { id: familyId } })
    }
    return 'OK'
}

class JoinAbort extends Error {
    constructor(public result: Exclude<JoinFamilyResult, 'OK'>) {
        super(result)
    }
}

@injectable()
export class FamilyRepository implements IFamilyRepository {
    async createFamily(data: Prisma.FamilyCreateInput) {
        return prisma.family.create({ data })
    }

    async findFamilyById(id: string) {
        return prisma.family.findUnique({
            where: { id },
            include: { users: true },
        })
    }

    async updateFamily(id: string, data: Prisma.FamilyUpdateInput) {
        return prisma.family.update({ where: { id }, data })
    }

    async listSettlements(familyId: string, month: string) {
        return prisma.coupleSettlement.findMany({ where: { familyId, month }, orderBy: { createdAt: 'asc' } })
    }

    async createSettlement(data: Prisma.CoupleSettlementUncheckedCreateInput) {
        return prisma.coupleSettlement.create({ data })
    }

    async countPersonalMembers(familyId: string) {
        return prisma.user.count({ where: { familyId, accountType: 'PERSONAL' } })
    }

    async findCoupleAccount(familyId: string) {
        return prisma.user.findFirst({ where: { familyId, accountType: 'COUPLE' } })
    }

    async createInvite(data: Prisma.FamilyInviteCreateInput) {
        return prisma.familyInvite.create({ data })
    }

    async findPendingInviteByFamilyId(familyId: string) {
        return prisma.familyInvite.findFirst({
            where: { familyId, status: 'PENDING' },
            orderBy: { createdAt: 'desc' },
        })
    }

    async findInviteByToken(token: string) {
        return prisma.familyInvite.findUnique({ where: { token } })
    }

    async updateInvite(id: string, data: Prisma.FamilyInviteUpdateInput) {
        return prisma.familyInvite.update({ where: { id }, data })
    }

    async leaveFamily(userId: string) {
        return prisma.$transaction((tx) => leaveFamilyInTx(tx, userId), {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        })
    }

    // Aceite atômico: queima o convite, confere a vaga e entra na família numa
    // transação serializável. Sem isso, dois aceites simultâneos (o mesmo
    // convite, ou a mesma pessoa em dois convites) passavam pelas checagens
    // antes de qualquer um gravar.
    async joinFamilyByInvite(inviteId: string, familyId: string, userId: string): Promise<JoinFamilyResult> {
        try {
            return await prisma.$transaction(async (tx) => {
                const claimed = await tx.familyInvite.updateMany({
                    where: { id: inviteId, status: 'PENDING' },
                    data: { status: 'ACCEPTED', acceptedById: userId },
                })
                if (claimed.count === 0) throw new JoinAbort('INVITE_USED')

                const members = await tx.user.count({ where: { familyId, accountType: 'PERSONAL' } })
                if (members >= 2) throw new JoinAbort('FAMILY_FULL')

                const joined = await tx.user.updateMany({ where: { id: userId, familyId: null }, data: { familyId } })
                if (joined.count === 0) throw new JoinAbort('ALREADY_IN_FAMILY')

                return 'OK' as const
            }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
        } catch (error: any) {
            if (error instanceof JoinAbort) return error.result
            // Conflito de serialização: outra transação mexeu na mesma família/convite.
            if (error?.code === 'P2034') return 'CONFLICT'
            throw error
        }
    }
}
