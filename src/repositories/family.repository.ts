import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'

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
}
