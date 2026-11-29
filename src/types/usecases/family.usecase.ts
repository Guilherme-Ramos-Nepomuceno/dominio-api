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

export type CoupleSplitMode = 'TOGETHER' | 'PROPORTIONAL' | 'HALF'

export interface CoupleSettlementResponse {
    id: string
    month: string
    fromUserId: string
    toUserId: string
    amount: number
    createdById: string
    createdAt: Date
}

export interface FamilyOverviewResponse {
    family: { id: string; name: string; coupleSplitMode: CoupleSplitMode } | null
    members: FamilyMemberResponse[]
    pendingInvite: { expiresAt: Date } | null
}

export interface IFamilyUseCase {
    createInvite(requesterId: string): Promise<FamilyInviteResponse>
    acceptInvite(requesterId: string, token: string): Promise<FamilyOverviewResponse>
    createCoupleAccount(requesterId: string): Promise<FamilyMemberResponse>
    listFamily(requesterId: string): Promise<FamilyOverviewResponse>
    leaveFamily(requesterId: string): Promise<void>
    updateSettings(requesterId: string, settings: { coupleSplitMode: CoupleSplitMode }): Promise<FamilyOverviewResponse>
    listSettlements(requesterId: string, month: string): Promise<CoupleSettlementResponse[]>
    createSettlement(requesterId: string, data: { month: string; fromUserId: string; toUserId: string; amount: number }): Promise<CoupleSettlementResponse>
}
