import { Prisma, Family, FamilyInvite, User, CoupleSettlement } from '@prisma/client'

export type FamilyWithUsers = Family & { users: User[] }

export type JoinFamilyResult = 'OK' | 'INVITE_USED' | 'FAMILY_FULL' | 'ALREADY_IN_FAMILY' | 'CONFLICT'

export interface IFamilyRepository {
    createFamily(data: Prisma.FamilyCreateInput): Promise<Family>
    findFamilyById(id: string): Promise<FamilyWithUsers | null>
    updateFamily(id: string, data: Prisma.FamilyUpdateInput): Promise<Family>
    listSettlements(familyId: string, month: string): Promise<CoupleSettlement[]>
    createSettlement(data: Prisma.CoupleSettlementUncheckedCreateInput): Promise<CoupleSettlement>
    countPersonalMembers(familyId: string): Promise<number>
    findCoupleAccount(familyId: string): Promise<User | null>

    createInvite(data: Prisma.FamilyInviteCreateInput): Promise<FamilyInvite>
    findPendingInviteByFamilyId(familyId: string): Promise<FamilyInvite | null>
    findInviteByToken(token: string): Promise<FamilyInvite | null>
    updateInvite(id: string, data: Prisma.FamilyInviteUpdateInput): Promise<FamilyInvite>
    joinFamilyByInvite(inviteId: string, familyId: string, userId: string): Promise<JoinFamilyResult>
    // Sai da família; o último membro leva a conta do casal junto (ver leaveFamilyInTx).
    leaveFamily(userId: string): Promise<'OK' | 'NOT_IN_FAMILY'>
}
