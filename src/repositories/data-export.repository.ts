import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { IDataExportRepository, RawAccountData } from '../types/protocols/data-export-repository.protocol'

// Lê tudo o que pertence a uma conta, para a exportação (PRD-002, seção 5.6).
// Os `select` explícitos são a lista do que NUNCA sai: hash da senha,
// credenciais e webhook da Pluggy, as chaves do push de cada aparelho e a
// chave de API da IA do assistente.
@injectable()
export class DataExportRepository implements IDataExportRepository {
    async collect(userId: string): Promise<RawAccountData | null> {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, name: true, email: true, accountType: true, familyId: true, createdAt: true, updatedAt: true, bankDirectInterestAt: true },
        })
        if (!user) return null

        const where = { userId }
        const [
            settings, cards, categories, categoryGroups, transactions, goals, savingsGoals, monthPlans, wishes,
            weekLeftoverSaves, categoryRules, pluggyCategoryMap, pluggyIgnoredTransactions, pushSubscriptions,
            notificationLogs, productEvents, pluggyConnection, family, savingsAdjustments, aiConnection,
            assistantConversations, mcpAccesses,
        ] = await Promise.all([
            prisma.setting.findUnique({ where }),
            prisma.card.findMany({ where, include: { invoices: true }, orderBy: { createdAt: 'asc' } }),
            prisma.category.findMany({ where, orderBy: { createdAt: 'asc' } }),
            prisma.categoryGroup.findMany({ where, orderBy: { order: 'asc' } }),
            prisma.transaction.findMany({ where, orderBy: { date: 'asc' } }),
            prisma.goal.findMany({ where, include: { allocations: true }, orderBy: { createdAt: 'asc' } }),
            prisma.savingsGoal.findMany({ where, include: { sources: true, investmentAllocations: true }, orderBy: { createdAt: 'asc' } }),
            prisma.monthPlan.findMany({ where, include: { categories: true }, orderBy: [{ year: 'asc' }, { month: 'asc' }] }),
            prisma.wish.findMany({ where, orderBy: { createdAt: 'asc' } }),
            prisma.weekLeftoverSave.findMany({ where, orderBy: { weekStart: 'asc' } }),
            prisma.categoryRule.findMany({ where, orderBy: { createdAt: 'asc' } }),
            prisma.pluggyCategoryMap.findMany({ where, orderBy: { createdAt: 'asc' } }),
            prisma.pluggyIgnoredTransaction.findMany({ where, orderBy: { createdAt: 'asc' } }),
            prisma.pushSubscription.findMany({ where, select: { userAgent: true, createdAt: true, lastUsedAt: true } }),
            prisma.notificationLog.findMany({ where, orderBy: { sentAt: 'asc' } }),
            prisma.productEvent.findMany({ where, select: { name: true, properties: true, createdAt: true }, orderBy: { createdAt: 'asc' } }),
            prisma.pluggyConnection.findUnique({
                where,
                select: {
                    createdAt: true,
                    items: {
                        select: {
                            pluggyItemId: true, createdAt: true, lastSyncedAt: true, syncFromDate: true, bankStatus: true,
                            bankUpdatedAt: true, consentExpiresAt: true,
                            accountMappings: { include: { pendingTransactions: true } },
                            investments: true,
                        },
                    },
                },
            }),
            user.familyId
                ? prisma.family.findUnique({
                    where: { id: user.familyId },
                    select: { name: true, coupleSplitMode: true, createdAt: true, settlements: { orderBy: { createdAt: 'asc' } } },
                })
                : Promise.resolve(null),
            prisma.savingsAdjustment.findMany({ where, orderBy: { createdAt: 'asc' } }),
            prisma.aiConnection.findUnique({ where, select: { provider: true, model: true, keyHint: true, dataConsentAt: true, createdAt: true, updatedAt: true } }),
            // O que a pessoa conversou (a transcrição); o histórico interno do
            // provedor e o system prompt ficam de fora (repetem dados já exportados).
            prisma.assistantConversation.findMany({
                where: { ownerId: userId },
                select: {
                    title: true, provider: true, model: true, accountId: true, transcript: true, createdAt: true, updatedAt: true,
                    actions: { select: { toolName: true, summary: true, status: true, createdAt: true, resolvedAt: true }, orderBy: { createdAt: 'asc' } },
                },
                orderBy: { createdAt: 'asc' },
            }),
            // Apps conectados por MCP (sem os hashes dos tokens).
            prisma.mcpToken.findMany({
                where: { ownerId: userId },
                select: { name: true, kind: true, accountId: true, scopes: true, createdAt: true, lastUsedAt: true, revokedAt: true, accessExpiresAt: true },
                orderBy: { createdAt: 'asc' },
            }),
        ])

        return {
            user, settings, cards, categories, categoryGroups, transactions, goals, savingsGoals, monthPlans, wishes,
            weekLeftoverSaves, categoryRules, pluggyCategoryMap, pluggyIgnoredTransactions, pushSubscriptions,
            notificationLogs, productEvents, pluggyConnection, family, savingsAdjustments, aiConnection,
            assistantConversations, mcpAccesses,
        }
    }
}
