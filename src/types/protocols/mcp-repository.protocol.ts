import { McpAuthRequest, McpOAuthClient, McpToken, McpTokenKind, Prisma } from '@prisma/client'

export interface CreateMcpTokenData {
    ownerId: string
    accountId: string
    kind: McpTokenKind
    name: string
    clientId: string | null
    scopes: string[]
    accessTokenHash: string
    accessExpiresAt: Date | null
    refreshTokenHash: string | null
    refreshExpiresAt: Date | null
    ownerTokenVersion: number
}

export type McpTokenWithAccount = McpToken & { account: { id: string; name: string | null; accountType: string } }

export interface IMcpRepository {
    findClient(id: string): Promise<McpOAuthClient | null>
    createClient(id: string, metadata: Prisma.InputJsonValue): Promise<McpOAuthClient>

    createAuthRequest(data: Omit<Prisma.McpAuthRequestUncheckedCreateInput, 'id'>): Promise<McpAuthRequest>
    findAuthRequest(id: string): Promise<McpAuthRequest | null>
    findAuthRequestByCode(codeHash: string): Promise<McpAuthRequest | null>
    // Aprova uma vez só (o pedido ainda não aprovado).
    approveAuthRequest(id: string, data: { approvedById: string; accountId: string; grantedScopes: string[]; codeHash: string }): Promise<boolean>
    // Usa o código uma vez só.
    consumeAuthCode(id: string): Promise<boolean>
    deleteAuthRequest(id: string): Promise<void>
    deleteExpiredAuthRequests(now: Date): Promise<void>

    createToken(data: CreateMcpTokenData): Promise<McpToken>
    findTokenByAccessHash(hash: string): Promise<McpToken | null>
    findTokenByRefreshHash(hash: string): Promise<McpToken | null>
    // Troca o par de tokens (refresh com rotação). false = alguém já trocou.
    rotateToken(id: string, currentRefreshHash: string, data: { accessTokenHash: string; accessExpiresAt: Date; refreshTokenHash: string; refreshExpiresAt: Date; scopes: string[] }): Promise<boolean>
    touchToken(id: string, at: Date): Promise<void>
    revokeToken(id: string): Promise<void>
    listActiveTokens(ownerId: string): Promise<McpTokenWithAccount[]>
    findToken(id: string): Promise<McpToken | null>
}
