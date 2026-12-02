import { injectable } from 'tsyringe'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma'
import { CreateMcpTokenData, IMcpRepository } from '../types/protocols/mcp-repository.protocol'

@injectable()
export class McpRepository implements IMcpRepository {
    async findClient(id: string) {
        return prisma.mcpOAuthClient.findUnique({ where: { id } })
    }

    async createClient(id: string, metadata: Prisma.InputJsonValue) {
        return prisma.mcpOAuthClient.create({ data: { id, metadata } })
    }

    async createAuthRequest(data: Omit<Prisma.McpAuthRequestUncheckedCreateInput, 'id'>) {
        return prisma.mcpAuthRequest.create({ data })
    }

    async findAuthRequest(id: string) {
        return prisma.mcpAuthRequest.findUnique({ where: { id } })
    }

    async findAuthRequestByCode(codeHash: string) {
        return prisma.mcpAuthRequest.findUnique({ where: { codeHash } })
    }

    async approveAuthRequest(id: string, data: { approvedById: string; accountId: string; grantedScopes: string[]; codeHash: string }) {
        const result = await prisma.mcpAuthRequest.updateMany({
            where: { id, approvedAt: null },
            data: { ...data, approvedAt: new Date() },
        })
        return result.count === 1
    }

    async consumeAuthCode(id: string) {
        const result = await prisma.mcpAuthRequest.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } })
        return result.count === 1
    }

    async deleteAuthRequest(id: string) {
        await prisma.mcpAuthRequest.deleteMany({ where: { id } })
    }

    async deleteExpiredAuthRequests(now: Date) {
        await prisma.mcpAuthRequest.deleteMany({ where: { expiresAt: { lt: now } } })
    }

    async createToken(data: CreateMcpTokenData) {
        return prisma.mcpToken.create({ data })
    }

    async findTokenByAccessHash(hash: string) {
        return prisma.mcpToken.findUnique({ where: { accessTokenHash: hash } })
    }

    async findTokenByRefreshHash(hash: string) {
        return prisma.mcpToken.findUnique({ where: { refreshTokenHash: hash } })
    }

    async rotateToken(
        id: string,
        currentRefreshHash: string,
        data: { accessTokenHash: string; accessExpiresAt: Date; refreshTokenHash: string; refreshExpiresAt: Date; scopes: string[] },
    ) {
        const result = await prisma.mcpToken.updateMany({ where: { id, refreshTokenHash: currentRefreshHash, revokedAt: null }, data })
        return result.count === 1
    }

    async touchToken(id: string, at: Date) {
        await prisma.mcpToken.update({ where: { id }, data: { lastUsedAt: at } })
    }

    async revokeToken(id: string) {
        await prisma.mcpToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } })
    }

    async listActiveTokens(ownerId: string) {
        return prisma.mcpToken.findMany({
            where: { ownerId, revokedAt: null },
            include: { account: { select: { id: true, name: true, accountType: true } } },
            orderBy: { createdAt: 'desc' },
        })
    }

    async findToken(id: string) {
        return prisma.mcpToken.findUnique({ where: { id } })
    }
}
