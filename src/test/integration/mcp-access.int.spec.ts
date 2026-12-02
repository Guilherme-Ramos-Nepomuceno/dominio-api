import 'reflect-metadata'
import { createHash, randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../../config/prisma'
import { env } from '../../config/env'
import { McpRepository } from '../../repositories/mcp.repository'
import { UserRepository } from '../../repositories/user.repository'
import { McpAccessService } from '../../services/mcp-access.service'
import { createUser, seedCouple } from './account-fixture'

// O provider OAuth do MCP contra o banco real, sem HTTP: o mesmo caminho que
// o SDK percorre (registro → authorize → aprovação no app → token → uso).

const original = { api: env.API_PUBLIC_URL, app: env.APP_PUBLIC_URL }
beforeAll(() => {
    ;(env as any).API_PUBLIC_URL = 'http://localhost:3334'
    ;(env as any).APP_PUBLIC_URL = 'http://localhost:3001'
})
afterAll(async () => {
    ;(env as any).API_PUBLIC_URL = original.api
    ;(env as any).APP_PUBLIC_URL = original.app
    await prisma.$disconnect()
})

const users = new UserRepository()
// Casal: acesso só se continuar no casal (o mesmo teste da API).
const familyAccess = {
    async canWrite(requesterId: string, targetId: string) {
        const [a, b] = await Promise.all([prisma.user.findUnique({ where: { id: requesterId } }), prisma.user.findUnique({ where: { id: targetId } })])
        return !!a?.familyId && a.familyId === b?.familyId && b?.accountType === 'COUPLE'
    },
}
const service = new McpAccessService(new McpRepository(), users, familyAccess)
const provider = service.oauthProvider()

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'

async function registerClient() {
    return provider.clientsStore.registerClient!({
        client_id: `cli-${randomBytes(6).toString('hex')}`,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: 'Claude',
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: 'none',
    } as any)
}

// Simula o /authorize: o provider grava o pedido e redireciona para o app.
async function authorize(client: any, scopes: string[]) {
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    let location = ''
    await provider.authorize(client, { redirectUri: REDIRECT, codeChallenge: challenge, state: 'abc', scopes }, { redirect: (url: string) => (location = url) } as any)
    return { requestId: new URL(location).searchParams.get('pedido')!, location, verifier, challenge }
}

describe('acesso MCP (banco real)', () => {
    it('OAuth completo: aprova, troca o código, usa, renova e revoga', async () => {
        const user = await createUser(prisma)
        const client = await registerClient()
        expect(await provider.clientsStore.getClient(client.client_id)).toMatchObject({ client_name: 'Claude' })

        const { requestId, location, challenge } = await authorize(client, ['dominio:read', 'dominio:write'])
        expect(location.startsWith('http://localhost:3001/conectar-ia?pedido=')).toBe(true)
        expect(await service.getAuthRequest(requestId)).toMatchObject({ clientName: 'Claude', redirectHost: 'claude.ai', wantsWrite: true })

        // Aprovou só leitura.
        const { redirectTo } = await service.approveAuthRequest(requestId, user.id, user.id, false)
        const code = new URL(redirectTo).searchParams.get('code')!
        expect(new URL(redirectTo).searchParams.get('state')).toBe('abc')
        expect(await provider.challengeForAuthorizationCode(client, code)).toBe(challenge)

        const tokens = await provider.exchangeAuthorizationCode(client, code, undefined, REDIRECT)
        expect(tokens.scope).toBe('dominio:read')
        await expect(provider.exchangeAuthorizationCode(client, code)).rejects.toThrow()

        const info = await provider.verifyAccessToken(tokens.access_token)
        expect(info).toMatchObject({ clientId: client.client_id, scopes: ['dominio:read'], extra: { ownerId: user.id, accountId: user.id } })

        // No banco, só o hash.
        const row = await prisma.mcpToken.findFirst({ where: { ownerId: user.id } })
        expect(row!.accessTokenHash).not.toBe(tokens.access_token)
        expect(row!.accessTokenHash).toHaveLength(64)

        // Renovar não pode ganhar escrita.
        await expect(provider.exchangeRefreshToken(client, tokens.refresh_token!, ['dominio:write'])).rejects.toThrow()
        const renewed = await provider.exchangeRefreshToken(client, tokens.refresh_token!)
        await expect(provider.verifyAccessToken(tokens.access_token)).rejects.toThrow()
        await provider.verifyAccessToken(renewed.access_token)

        // Outro cliente não revoga o token deste; o próprio sim.
        const other = await registerClient()
        await provider.revokeToken!(other, { token: renewed.access_token })
        await provider.verifyAccessToken(renewed.access_token)
        await provider.revokeToken!(client, { token: renewed.refresh_token! })
        await expect(provider.verifyAccessToken(renewed.access_token)).rejects.toThrow()

        await users.deleteAccount(user.id)
        expect(await prisma.mcpToken.count({ where: { ownerId: user.id } })).toBe(0)
    })

    it('código de outro cliente não vale', async () => {
        const user = await createUser(prisma)
        const client = await registerClient()
        const intruder = await registerClient()
        const { requestId } = await authorize(client, [])
        const { redirectTo } = await service.approveAuthRequest(requestId, user.id, user.id, true)
        const code = new URL(redirectTo).searchParams.get('code')!
        await expect(provider.challengeForAuthorizationCode(intruder, code)).rejects.toThrow()
        await expect(provider.exchangeAuthorizationCode(intruder, code)).rejects.toThrow()
        await users.deleteAccount(user.id)
    })

    it('token pessoal: só aparece uma vez, vence e cai com "sair de todos os aparelhos"', async () => {
        const user = await createUser(prisma)
        const { token } = await service.createPersonalToken(user.id, user.id, { name: 'Claude Code', write: true })
        expect(token.startsWith('dmn_pat_')).toBe(true)
        const info = await provider.verifyAccessToken(token)
        expect(info.scopes).toEqual(['dominio:read', 'dominio:write'])
        expect(info.expiresAt! * 1000).toBeGreaterThan(Date.now() + 170 * 24 * 60 * 60 * 1000)

        const view = await service.getAccess(user.id)
        expect(view.tokens).toEqual([expect.objectContaining({ name: 'Claude Code', kind: 'PERSONAL', canWrite: true })])
        expect(JSON.stringify(view)).not.toContain(token)

        await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } })
        await expect(provider.verifyAccessToken(token)).rejects.toThrow()
        expect((await service.getAccess(user.id)).tokens).toHaveLength(0)
        await users.deleteAccount(user.id)
    })

    it('acesso à conta do casal cai quando a pessoa sai do casal', async () => {
        const { a, b, couple, family } = await seedCouple(prisma)
        const { token } = await service.createPersonalToken(a.id, couple.id, { name: 'Cursor', write: false })
        expect((await provider.verifyAccessToken(token)).extra).toMatchObject({ ownerId: a.id, accountId: couple.id })

        await prisma.user.update({ where: { id: a.id }, data: { familyId: null } })
        await expect(provider.verifyAccessToken(token)).rejects.toThrow()

        await prisma.user.update({ where: { id: a.id }, data: { familyId: family.id } })
        await users.deleteAccount(a.id)
        await users.deleteAccount(b.id)
    })

    it('demo não cria acesso e pedido vencido não abre', async () => {
        const demo = await createUser(prisma, { isDemo: true })
        await expect(service.createPersonalToken(demo.id, demo.id, { name: 'x', write: false })).rejects.toMatchObject({ statusCode: 403 })

        const client = await registerClient()
        const { requestId } = await authorize(client, [])
        await prisma.mcpAuthRequest.update({ where: { id: requestId }, data: { expiresAt: new Date(Date.now() - 1000) } })
        await expect(service.getAuthRequest(requestId)).rejects.toMatchObject({ statusCode: 410 })
        await users.deleteAccount(demo.id)
    })
})
