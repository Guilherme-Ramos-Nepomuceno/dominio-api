import { inject, injectable } from 'tsyringe'
import type { Response } from 'express'
import type { McpToken, Prisma } from '@prisma/client'
import type { OAuthServerProvider, AuthorizationParams } from '@modelcontextprotocol/sdk/server/auth/provider.js'
import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js'
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type { OAuthClientInformationFull, OAuthTokenRevocationRequest, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js'
import { InvalidGrantError, InvalidRequestError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { env } from '../config/env'
import { IMcpRepository } from '../types/protocols/mcp-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import {
    ACCESS_TOKEN_TTL_S,
    AUTH_CODE_TTL_MS,
    AUTH_REQUEST_TTL_MS,
    PERSONAL_TOKEN_TTL_MS,
    REFRESH_TOKEN_TTL_S,
    SCOPE_WRITE,
    hashToken,
    newToken,
    normalizeScopes,
} from '../mcp/tokens'

// Acesso de clientes MCP (Claude, ChatGPT, Cursor...) a uma conta do Domínio.
//
// Dois caminhos dão no mesmo McpToken:
// - OAuth (conector do claude.ai, ChatGPT): o SDK do MCP cuida dos endpoints;
//   esta classe é o "provider" — guarda clientes, manda a pessoa para a tela
//   de aprovação do app e emite/confere tokens.
// - Token pessoal: criado na tela de configurações, para colar no Claude
//   Code, Cursor, VS Code.
//
// Todo acesso vale para UMA conta (a pessoal ou a do casal) e cai junto com
// "Sair de todos os aparelhos" (User.tokenVersion) ou ao sair do casal.

export interface McpAuthExtra {
    tokenId: string
    ownerId: string
    accountId: string
}

export interface McpAccessView {
    enabled: boolean
    serverUrl: string | null
    tokens: Array<{
        id: string
        name: string
        kind: 'PERSONAL' | 'OAUTH'
        account: { id: string; name: string | null; isCouple: boolean }
        canWrite: boolean
        lastUsedAt: string | null
        // Token pessoal: quando vence. OAuth: o cliente renova sozinho (null).
        expiresAt: string | null
        createdAt: string
    }>
}

export interface AuthRequestView {
    id: string
    clientName: string
    redirectHost: string
    wantsWrite: boolean
    expiresAt: string
}

const TOUCH_EVERY_MS = 5 * 60 * 1000

@injectable()
export class McpAccessService {
    constructor(
        @inject(TOKENS.McpRepository) private repository: IMcpRepository,
        @inject(TOKENS.UserRepository) private users: Pick<IUserRepository, 'findById'>,
        @inject(TOKENS.FamilyAccessService) private familyAccess: Pick<IFamilyAccessUseCase, 'canWrite'>,
    ) { }

    static isEnabled(): boolean {
        return !!env.API_PUBLIC_URL && !!env.APP_PUBLIC_URL
    }

    static serverUrl(): string | null {
        return env.API_PUBLIC_URL ? new URL('/mcp', env.API_PUBLIC_URL).href : null
    }

    // --- Tela do app ---

    async getAccess(ownerId: string): Promise<McpAccessView> {
        const tokens = await this.repository.listActiveTokens(ownerId)
        return {
            enabled: McpAccessService.isEnabled(),
            serverUrl: McpAccessService.serverUrl(),
            tokens: tokens.map((t) => ({
                id: t.id,
                name: t.name,
                kind: t.kind,
                account: { id: t.account.id, name: t.account.name, isCouple: t.account.accountType === 'COUPLE' },
                canWrite: t.scopes.includes(SCOPE_WRITE),
                lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
                expiresAt: t.kind === 'PERSONAL' ? (t.accessExpiresAt?.toISOString() ?? null) : null,
                createdAt: t.createdAt.toISOString(),
            })),
        }
    }

    async createPersonalToken(ownerId: string, accountId: string, data: { name: string; write: boolean }): Promise<{ token: string; id: string }> {
        this.requireEnabled()
        const owner = await this.requireRealOwner(ownerId)
        const token = newToken('dmn_pat')
        const created = await this.repository.createToken({
            ownerId,
            accountId,
            kind: 'PERSONAL',
            name: data.name,
            clientId: null,
            scopes: normalizeScopes(undefined, data.write),
            accessTokenHash: hashToken(token),
            accessExpiresAt: new Date(Date.now() + PERSONAL_TOKEN_TTL_MS),
            refreshTokenHash: null,
            refreshExpiresAt: null,
            ownerTokenVersion: owner.tokenVersion,
        })
        // Única vez em que o token aparece.
        return { token, id: created.id }
    }

    async revokeAccess(ownerId: string, tokenId: string): Promise<void> {
        const token = await this.repository.findToken(tokenId)
        if (!token || token.ownerId !== ownerId) throw new AppError('Acesso não encontrado', 404)
        await this.repository.revokeToken(tokenId)
    }

    async getAuthRequest(id: string): Promise<AuthRequestView> {
        const request = await this.openAuthRequest(id)
        const client = await this.repository.findClient(request.clientId)
        const metadata = (client?.metadata ?? {}) as Partial<OAuthClientInformationFull>
        return {
            id: request.id,
            clientName: metadata.client_name?.slice(0, 80) || 'Um aplicativo',
            redirectHost: new URL(request.redirectUri).host,
            wantsWrite: request.scopes.length === 0 || request.scopes.includes(SCOPE_WRITE),
            expiresAt: request.expiresAt.toISOString(),
        }
    }

    // A pessoa aprovou na tela do app: gera o código e devolve para onde ir.
    async approveAuthRequest(id: string, ownerId: string, accountId: string, allowWrite: boolean): Promise<{ redirectTo: string }> {
        const request = await this.openAuthRequest(id)
        await this.requireRealOwner(ownerId)
        const code = newToken('dmn_code')
        const approved = await this.repository.approveAuthRequest(id, {
            approvedById: ownerId,
            accountId,
            grantedScopes: normalizeScopes(request.scopes, allowWrite),
            codeHash: hashToken(code),
        })
        if (!approved) throw new AppError('Esse pedido já foi respondido', 409)
        const url = new URL(request.redirectUri)
        url.searchParams.set('code', code)
        if (request.state) url.searchParams.set('state', request.state)
        return { redirectTo: url.href }
    }

    async denyAuthRequest(id: string): Promise<{ redirectTo: string }> {
        const request = await this.openAuthRequest(id)
        await this.repository.deleteAuthRequest(id)
        const url = new URL(request.redirectUri)
        url.searchParams.set('error', 'access_denied')
        url.searchParams.set('error_description', 'A pessoa recusou o acesso')
        if (request.state) url.searchParams.set('state', request.state)
        return { redirectTo: url.href }
    }

    // --- Provider OAuth (usado pelo SDK do MCP) ---

    oauthProvider(): OAuthServerProvider {
        const clientsStore: OAuthRegisteredClientsStore = {
            getClient: async (clientId) => {
                const client = await this.repository.findClient(clientId)
                return client ? (client.metadata as unknown as OAuthClientInformationFull) : undefined
            },
            registerClient: async (client) => {
                const full = client as OAuthClientInformationFull
                await this.repository.createClient(full.client_id, full as unknown as Prisma.InputJsonValue)
                return full
            },
        }

        return {
            clientsStore,
            authorize: (client, params, res) => this.startAuthorization(client, params, res),
            challengeForAuthorizationCode: async (client, code) => (await this.redeemableCode(client, code)).codeChallenge,
            exchangeAuthorizationCode: (client, code, _verifier, redirectUri) => this.exchangeCode(client, code, redirectUri),
            exchangeRefreshToken: (client, refreshToken, scopes) => this.refresh(client, refreshToken, scopes),
            verifyAccessToken: (token) => this.verifyAccessToken(token),
            revokeToken: (client, request) => this.revokeByClient(client, request),
        }
    }

    private async startAuthorization(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response): Promise<void> {
        const now = new Date()
        await this.repository.deleteExpiredAuthRequests(now)
        const request = await this.repository.createAuthRequest({
            clientId: client.client_id,
            redirectUri: params.redirectUri,
            codeChallenge: params.codeChallenge,
            state: params.state ?? null,
            scopes: params.scopes ?? [],
            resource: params.resource?.href ?? null,
            expiresAt: new Date(now.getTime() + AUTH_REQUEST_TTL_MS),
            grantedScopes: [],
        })
        const consent = new URL('/conectar-ia', env.APP_PUBLIC_URL)
        consent.searchParams.set('pedido', request.id)
        res.redirect(consent.href)
    }

    private async redeemableCode(client: OAuthClientInformationFull, code: string) {
        const request = await this.repository.findAuthRequestByCode(hashToken(code))
        if (
            !request ||
            request.clientId !== client.client_id ||
            request.usedAt ||
            !request.approvedAt ||
            Date.now() - request.approvedAt.getTime() > AUTH_CODE_TTL_MS ||
            !request.approvedById ||
            !request.accountId
        ) {
            throw new InvalidGrantError('Código inválido ou expirado')
        }
        return request as typeof request & { approvedById: string; accountId: string }
    }

    private async exchangeCode(client: OAuthClientInformationFull, code: string, redirectUri?: string): Promise<OAuthTokens> {
        const request = await this.redeemableCode(client, code)
        if (redirectUri && redirectUri !== request.redirectUri) throw new InvalidGrantError('redirect_uri diferente do pedido')
        if (!(await this.repository.consumeAuthCode(request.id))) throw new InvalidGrantError('Código já usado')

        const owner = await this.users.findById(request.approvedById)
        if (!owner) throw new InvalidGrantError('Conta não encontrada')

        const access = newToken('dmn_at')
        const refresh = newToken('dmn_rt')
        const now = Date.now()
        await this.repository.createToken({
            ownerId: request.approvedById,
            accountId: request.accountId,
            kind: 'OAUTH',
            name: client.client_name?.slice(0, 80) || 'Cliente MCP',
            clientId: client.client_id,
            scopes: request.grantedScopes,
            accessTokenHash: hashToken(access),
            accessExpiresAt: new Date(now + ACCESS_TOKEN_TTL_S * 1000),
            refreshTokenHash: hashToken(refresh),
            refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_S * 1000),
            ownerTokenVersion: owner.tokenVersion,
        })
        await this.repository.deleteAuthRequest(request.id)
        return { access_token: access, token_type: 'bearer', expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope: request.grantedScopes.join(' ') }
    }

    private async refresh(client: OAuthClientInformationFull, refreshToken: string, scopes?: string[]): Promise<OAuthTokens> {
        const currentHash = hashToken(refreshToken)
        const token = await this.repository.findTokenByRefreshHash(currentHash)
        if (!token || token.clientId !== client.client_id || token.revokedAt || !token.refreshExpiresAt || token.refreshExpiresAt.getTime() < Date.now()) {
            throw new InvalidGrantError('Refresh token inválido ou expirado')
        }
        await this.assertStillValid(token)
        // Pode pedir menos, nunca mais do que foi aprovado.
        const nextScopes = scopes && scopes.length ? scopes.filter((s) => token.scopes.includes(s)) : token.scopes
        if (nextScopes.length === 0) throw new InvalidRequestError('Escopo não aprovado')

        const access = newToken('dmn_at')
        const refresh = newToken('dmn_rt')
        const now = Date.now()
        const rotated = await this.repository.rotateToken(token.id, currentHash, {
            accessTokenHash: hashToken(access),
            accessExpiresAt: new Date(now + ACCESS_TOKEN_TTL_S * 1000),
            refreshTokenHash: hashToken(refresh),
            refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_S * 1000),
            scopes: nextScopes,
        })
        if (!rotated) throw new InvalidGrantError('Refresh token já usado')
        return { access_token: access, token_type: 'bearer', expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope: nextScopes.join(' ') }
    }

    async verifyAccessToken(token: string): Promise<AuthInfo> {
        const row = await this.repository.findTokenByAccessHash(hashToken(token))
        if (!row || row.revokedAt || !row.accessExpiresAt) throw new InvalidTokenError('Token inválido')
        if (row.accessExpiresAt.getTime() < Date.now()) throw new InvalidTokenError('Token expirado')
        await this.assertStillValid(row)

        const now = new Date()
        if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) await this.repository.touchToken(row.id, now)

        const extra: McpAuthExtra = { tokenId: row.id, ownerId: row.ownerId, accountId: row.accountId }
        return {
            token,
            clientId: row.clientId ?? 'personal',
            scopes: row.scopes,
            expiresAt: Math.floor(row.accessExpiresAt.getTime() / 1000),
            extra: { ...extra },
        }
    }

    private async revokeByClient(client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest): Promise<void> {
        const hash = hashToken(request.token)
        const token = (await this.repository.findTokenByAccessHash(hash)) ?? (await this.repository.findTokenByRefreshHash(hash))
        // RFC 7009: token desconhecido não é erro.
        if (token && token.clientId === client.client_id) await this.repository.revokeToken(token.id)
    }

    // --- Apoio ---

    // Sessões encerradas, conta apagada ou fora do casal: o acesso cai.
    private async assertStillValid(token: McpToken): Promise<void> {
        const owner = await this.users.findById(token.ownerId)
        if (!owner || owner.tokenVersion !== token.ownerTokenVersion) {
            await this.repository.revokeToken(token.id)
            throw new InvalidTokenError('Acesso encerrado')
        }
        if (token.accountId !== token.ownerId && !(await this.familyAccess.canWrite(token.ownerId, token.accountId))) {
            await this.repository.revokeToken(token.id)
            throw new InvalidTokenError('Sem acesso à conta')
        }
    }

    private async openAuthRequest(id: string) {
        const request = await this.repository.findAuthRequest(id)
        if (!request || request.approvedAt || request.expiresAt.getTime() < Date.now()) {
            throw new AppError('Esse pedido de acesso expirou. Volte ao aplicativo e tente conectar de novo.', 410)
        }
        return request
    }

    private requireEnabled(): void {
        if (!McpAccessService.isEnabled()) throw new AppError('A conexão com outras IAs não está disponível neste servidor', 503)
    }

    private async requireRealOwner(ownerId: string) {
        const owner = await this.users.findById(ownerId)
        if (!owner) throw new AppError('Conta não encontrada', 404)
        if (owner.isDemo) throw new AppError('No demo, isso fica desligado. Crie sua conta para usar.', 403)
        return owner
    }
}
