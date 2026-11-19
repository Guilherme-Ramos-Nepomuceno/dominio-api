import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma, PaymentMethod } from '@prisma/client'
import { IPluggyRepository, PluggyItemHealthData, PluggyInvestmentData } from '../types/protocols/pluggy-repository.protocol'

@injectable()
export class PluggyRepository implements IPluggyRepository {
    async findConnectionByUserId(userId: string) {
        return prisma.pluggyConnection.findUnique({
            where: { userId },
            include: { items: { include: { accountMappings: true } } },
        })
    }

    async tryAcquireSyncLock(connectionId: string, now: Date, staleBefore: Date) {
        const result = await prisma.pluggyConnection.updateMany({
            where: {
                id: connectionId,
                OR: [{ syncStartedAt: null }, { syncStartedAt: { lt: staleBefore } }],
            },
            data: { syncStartedAt: now },
        })
        return result.count === 1
    }

    async releaseSyncLock(connectionId: string, startedAt: Date) {
        await prisma.pluggyConnection.updateMany({
            where: { id: connectionId, syncStartedAt: startedAt },
            data: { syncStartedAt: null },
        })
    }

    // Credencial nova = outra aplicação na Pluggy: o webhook antigo (se havia)
    // pertence à aplicação anterior, então a referência a ele é zerada.
    async upsertConnection(userId: string, clientIdCiphertext: string, clientSecretCiphertext: string) {
        return prisma.pluggyConnection.upsert({
            where: { userId },
            create: { userId, clientIdCiphertext, clientSecretCiphertext },
            update: { clientIdCiphertext, clientSecretCiphertext, webhookId: null, webhookSecretHash: null, webhookEvent: null },
        })
    }

    async findConnectionById(id: string) {
        return prisma.pluggyConnection.findUnique({
            where: { id },
            include: { items: { include: { accountMappings: true } } },
        })
    }

    async setWebhook(connectionId: string, webhookId: string | null, webhookSecretHash: string | null, webhookEvent: string | null = null) {
        await prisma.pluggyConnection.update({ where: { id: connectionId }, data: { webhookId, webhookSecretHash, webhookEvent } })
    }

    async setWebhookEvent(connectionId: string, webhookEvent: string) {
        await prisma.pluggyConnection.update({ where: { id: connectionId }, data: { webhookEvent } })
    }

    // Guarda o momento mais antigo ainda não avisado — dois syncs seguidos
    // antes do push não podem "esconder" as pendências do primeiro.
    async markBankNotifyPending(connectionId: string, since: Date) {
        await prisma.pluggyConnection.updateMany({
            where: { id: connectionId, bankNotifyPendingSince: null },
            data: { bankNotifyPendingSince: since },
        })
    }

    async clearBankNotifyPending(connectionId: string) {
        await prisma.pluggyConnection.update({ where: { id: connectionId }, data: { bankNotifyPendingSince: null } })
    }

    async countPendingCreatedSince(userId: string, since: Date) {
        return prisma.pluggyPendingTransaction.count({
            where: { accountMapping: { item: { connection: { userId } } }, createdAt: { gte: since } },
        })
    }

    async createItem(connectionId: string, pluggyItemId: string, syncFromDate?: Date) {
        return prisma.pluggyItem.create({ data: { connectionId, pluggyItemId, syncFromDate } })
    }

    async findItemById(id: string) {
        return prisma.pluggyItem.findUnique({ where: { id } })
    }

    async findItemByPluggyItemId(pluggyItemId: string) {
        return prisma.pluggyItem.findUnique({ where: { pluggyItemId } })
    }

    async updateItemLastSyncedAt(id: string, date: Date | null) {
        return prisma.pluggyItem.update({ where: { id }, data: { lastSyncedAt: date } })
    }

    async updateItemSyncFromDate(id: string, syncFromDate: Date | null) {
        return prisma.pluggyItem.update({ where: { id }, data: { syncFromDate } })
    }

    async deleteItem(id: string) {
        return prisma.pluggyItem.delete({ where: { id } })
    }

    async updateItemHealth(id: string, data: PluggyItemHealthData) {
        await prisma.pluggyItem.update({ where: { id }, data })
    }

    async findItemsWithCardsByUserId(userId: string) {
        return prisma.pluggyItem.findMany({
            where: { connection: { userId } },
            include: { accountMappings: { include: { card: { select: { name: true, bankName: true } } } } },
            orderBy: { createdAt: 'asc' },
        })
    }

    async upsertInvestment(itemId: string, data: PluggyInvestmentData) {
        return prisma.pluggyInvestment.upsert({
            where: { pluggyInvestmentId: data.pluggyInvestmentId },
            create: { itemId, ...data },
            update: { ...data },
        })
    }

    async findInvestmentsByUserId(userId: string) {
        return prisma.pluggyInvestment.findMany({
            where: { item: { connection: { userId } } },
            include: { allocations: { select: { savingsGoalId: true, amount: true, savingsGoal: { select: { name: true } } } } },
            orderBy: [{ balance: 'desc' }, { name: 'asc' }],
        })
    }

    async findInvestmentForUser(userId: string, id: string) {
        return prisma.pluggyInvestment.findFirst({ where: { id, item: { connection: { userId } } } })
    }

    async setInvestmentSavingsGoal(id: string, savingsGoalId: string | null) {
        return prisma.pluggyInvestment.update({ where: { id }, data: { savingsGoalId } })
    }

    async sumInvestmentBalanceByGoal(savingsGoalIds: string[]) {
        const totals = new Map<string, number>()
        if (savingsGoalIds.length === 0) return totals
        const rows = await prisma.pluggyInvestment.groupBy({
            by: ['savingsGoalId'],
            where: { savingsGoalId: { in: savingsGoalIds } },
            _sum: { balance: true },
        })
        for (const row of rows) {
            if (row.savingsGoalId) totals.set(row.savingsGoalId, Number(row._sum.balance ?? 0))
        }
        return totals
    }

    async findLinkedSavingsGoalIds(userId: string) {
        const rows = await prisma.pluggyInvestment.findMany({
            where: { item: { connection: { userId } }, savingsGoalId: { not: null } },
            select: { savingsGoalId: true },
            distinct: ['savingsGoalId'],
        })
        return rows.map((r) => r.savingsGoalId).filter((id): id is string => !!id)
    }

    async deletePendingBefore(itemId: string, before: Date) {
        return prisma.pluggyPendingTransaction.deleteMany({
            where: { accountMapping: { itemId }, date: { lt: before } },
        })
    }

    async createAccountMapping(
        itemId: string,
        pluggyAccountId: string,
        cardId: string,
        paymentMethod?: PaymentMethod,
        identity?: { ownerName: string | null; taxNumber: string | null; transferNumber: string | null },
    ) {
        return prisma.pluggyAccountMapping.create({
            data: { itemId, pluggyAccountId, cardId, paymentMethod, ...identity },
        })
    }

    async findIdentityRegistry(userIds: string[]) {
        if (userIds.length === 0) return []
        const mappings = await prisma.pluggyAccountMapping.findMany({
            where: { item: { connection: { userId: { in: userIds } } } },
            include: { item: { include: { connection: true } } },
        })
        return mappings.map((m) => ({
            cardId: m.cardId,
            userId: m.item.connection.userId,
            ownerName: m.ownerName,
            taxNumber: m.taxNumber,
            transferNumber: m.transferNumber,
            paymentMethod: m.paymentMethod,
        }))
    }

    async findAccountMappingsByUserId(userId: string) {
        return prisma.pluggyAccountMapping.findMany({
            where: { item: { connection: { userId } } },
            include: { item: true },
        })
    }

    async findAccountMappingById(id: string) {
        return prisma.pluggyAccountMapping.findUnique({ where: { id }, include: { item: true } })
    }

    // Idempotente por `externalId` — um novo sync que já viu essa transação
    // (ainda pendente ou já revisada e apagada como "sem novidade") não gera
    // duplicata nem sobrescreve edições que a pessoa já tenha feito na linha.
    async upsertPendingTransaction(data: Prisma.PluggyPendingTransactionUncheckedCreateInput) {
        return prisma.pluggyPendingTransaction.upsert({
            where: { externalId: data.externalId },
            create: data,
            update: {},
        })
    }

    async refreshMatchIfUndecided(externalId: string, data: { matchedInvoiceCardId: string | null; matchedInvoiceMonth: string | null }) {
        await prisma.pluggyPendingTransaction.updateMany({
            where: { externalId, invoicePaymentDecision: null },
            data,
        })
    }

    async setPendingBillId(externalId: string, pluggyBillId: string) {
        await prisma.pluggyPendingTransaction.updateMany({ where: { externalId }, data: { pluggyBillId } })
    }

    async refreshManualMatchIfUndecided(externalId: string, matchedManualTransactionId: string | null) {
        await prisma.pluggyPendingTransaction.updateMany({
            where: { externalId, duplicateDecision: null },
            data: { matchedManualTransactionId },
        })
    }

    async refreshTransferMatch(
        externalId: string,
        data: { matchedTransferCardId: string | null; matchedTransferMemberId: string | null; categoryIdIfUnset?: string },
    ) {
        const { categoryIdIfUnset, ...matchData } = data
        await prisma.pluggyPendingTransaction.updateMany({
            where: { externalId },
            data: matchData,
        })
        if (categoryIdIfUnset) {
            await prisma.pluggyPendingTransaction.updateMany({
                where: { externalId, categoryId: null },
                data: { categoryId: categoryIdIfUnset, suggestedCategoryId: categoryIdIfUnset },
            })
        }
    }

    async findExistingPendingExternalIds(externalIds: string[]) {
        if (externalIds.length === 0) return []
        const rows = await prisma.pluggyPendingTransaction.findMany({
            where: { externalId: { in: externalIds } },
            select: { externalId: true },
        })
        return rows.map((r) => r.externalId)
    }

    async deletePendingByExternalIds(externalIds: string[]) {
        if (externalIds.length === 0) return { count: 0 }
        return prisma.pluggyPendingTransaction.deleteMany({ where: { externalId: { in: externalIds } } })
    }

    async deletePendingByExternalIdsForItem(pluggyItemId: string, externalIds: string[]) {
        if (externalIds.length === 0) return { count: 0 }
        return prisma.pluggyPendingTransaction.deleteMany({
            where: { externalId: { in: externalIds }, accountMapping: { item: { pluggyItemId } } },
        })
    }

    async findPendingByExternalIdsForItem(pluggyItemId: string, externalIds: string[]) {
        if (externalIds.length === 0) return []
        return prisma.pluggyPendingTransaction.findMany({
            where: { externalId: { in: externalIds }, accountMapping: { item: { pluggyItemId } } },
        })
    }

    async findPendingByUserId(userId: string) {
        return prisma.pluggyPendingTransaction.findMany({
            where: { accountMapping: { item: { connection: { userId } } } },
            include: { accountMapping: { include: { item: true } } },
            orderBy: { date: 'desc' },
        })
    }

    async findPendingByIds(userId: string, ids: string[]) {
        if (ids.length === 0) return []
        return prisma.pluggyPendingTransaction.findMany({
            where: { id: { in: ids }, accountMapping: { item: { connection: { userId } } } },
            include: { accountMapping: { include: { item: true } } },
        })
    }

    async updatePending(id: string, data: Prisma.PluggyPendingTransactionUpdateInput) {
        return prisma.pluggyPendingTransaction.update({ where: { id }, data })
    }

    async deletePendingByIds(ids: string[]) {
        if (ids.length === 0) return { count: 0 }
        return prisma.pluggyPendingTransaction.deleteMany({ where: { id: { in: ids } } })
    }

    async countPendingByUserId(userId: string) {
        return prisma.pluggyPendingTransaction.count({
            where: { accountMapping: { item: { connection: { userId } } } },
        })
    }
}
