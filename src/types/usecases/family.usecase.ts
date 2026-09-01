export interface FamilyInviteResponse {
    token: string
    expiresAt: Date
}

export interface FamilyMemberResponse {
    id: string
    name: string | null
    email: string
    accountType: 'PERSONAL' | 'COUPLE'
}

export interface FamilyOverviewResponse {
    family: { id: string; name: string } | null
    members: FamilyMemberResponse[]
    pendingInvite: { expiresAt: Date } | null
}

export interface IFamilyUseCase {
    createInvite(requesterId: string): Promise<FamilyInviteResponse>
    acceptInvite(requesterId: string, token: string): Promise<FamilyOverviewResponse>
    createCoupleAccount(requesterId: string): Promise<FamilyMemberResponse>
    listFamily(requesterId: string): Promise<FamilyOverviewResponse>
}
