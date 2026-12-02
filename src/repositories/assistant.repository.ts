import { injectable } from 'tsyringe'
import { AssistantActionStatus, Prisma } from '@prisma/client'
import { prisma } from '../config/prisma'
import { CreateConversationData, IAssistantRepository, SaveAiConnectionData } from '../types/protocols/assistant-repository.protocol'

@injectable()
export class AssistantRepository implements IAssistantRepository {
    async findConnection(userId: string) {
        return prisma.aiConnection.findUnique({ where: { userId } })
    }

    async upsertConnection(userId: string, data: SaveAiConnectionData) {
        return prisma.aiConnection.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    }

    async updateConnectionModel(userId: string, model: string) {
        return prisma.aiConnection.update({ where: { userId }, data: { model } })
    }

    async deleteConnection(userId: string) {
        await prisma.aiConnection.deleteMany({ where: { userId } })
    }

    async createConversation(data: CreateConversationData) {
        return prisma.assistantConversation.create({ data: { ...data, messages: [], transcript: [] } })
    }

    async findConversation(id: string) {
        return prisma.assistantConversation.findUnique({ where: { id } })
    }

    async listConversations(ownerId: string, accountId: string, limit: number) {
        return prisma.assistantConversation.findMany({
            where: { ownerId, accountId },
            select: { id: true, title: true, provider: true, model: true, createdAt: true, updatedAt: true },
            orderBy: { updatedAt: 'desc' },
            take: limit,
        })
    }

    async saveConversationTurn(
        id: string,
        expectedVersion: number,
        data: { messages: Prisma.InputJsonValue; transcript: Prisma.InputJsonValue; title?: string },
    ) {
        const result = await prisma.assistantConversation.updateMany({
            where: { id, version: expectedVersion },
            data: { ...data, version: { increment: 1 } },
        })
        return result.count === 1
    }

    // Só o título: não mexe na version (não disputa com a próxima mensagem).
    async updateConversationTitle(id: string, title: string) {
        await prisma.assistantConversation.updateMany({ where: { id }, data: { title } })
    }

    async deleteConversation(id: string) {
        await prisma.assistantConversation.deleteMany({ where: { id } })
    }

    async createAction(data: { conversationId: string; toolName: string; input: Prisma.InputJsonValue; summary: string }) {
        return prisma.assistantAction.create({ data })
    }

    async findAction(id: string) {
        return prisma.assistantAction.findUnique({ where: { id }, include: { conversation: true } })
    }

    async claimAction(id: string, status: AssistantActionStatus) {
        const result = await prisma.assistantAction.updateMany({ where: { id, status: 'PENDING' }, data: { status, resolvedAt: new Date() } })
        return result.count === 1
    }

    async finishAction(id: string, data: { status: AssistantActionStatus; result?: Prisma.InputJsonValue; error?: string }) {
        return prisma.assistantAction.update({ where: { id }, data: { ...data, resolvedAt: new Date() } })
    }

    async listActions(conversationId: string) {
        return prisma.assistantAction.findMany({ where: { conversationId }, orderBy: { createdAt: 'asc' } })
    }

    async listResolvedSince(conversationId: string, since: Date) {
        return prisma.assistantAction.findMany({
            where: { conversationId, status: { not: 'PENDING' }, resolvedAt: { gt: since } },
            orderBy: { resolvedAt: 'asc' },
        })
    }
}
