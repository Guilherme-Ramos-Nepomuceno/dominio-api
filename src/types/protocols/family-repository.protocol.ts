import { Prisma, Family, FamilyInvite, User } from '@prisma/client'

export type FamilyWithUsers = Family & { users: User[] }

export interface IFamilyRepository {
    createFamily(data: Prisma.FamilyCreateInput): Promise<Family>
    findFamilyById(id: string): Promise<FamilyWithUsers | null>
    countPersonalMembers(familyId: string): Promise<number>
    findCoupleAccount(familyId: string): Promise<User | null>

    createInvite(data: Prisma.FamilyInviteCreateInput): Promise<FamilyInvite>
    findPendingInviteByFamilyId(familyId: string): Promise<FamilyInvite | null>
    findInviteByToken(token: string): Promise<FamilyInvite | null>
    updateInvite(id: string, data: Prisma.FamilyInviteUpdateInput): Promise<FamilyInvite>
}
