import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { IPushRepository } from '../types/protocols/push-repository.protocol'

@injectable()
export class PushRepository implements IPushRepository {
    async upsertSubscription(data: { userId: string; endpoint: string; p256dh: string; auth: string; userAgent?: string | null }) {
        const { endpoint, ...rest } = data
        return prisma.pushSubscription.upsert({
            where: { endpoint },
            create: { endpoint, ...rest },
            update: rest,
        })
    }

    async deleteSubscription(userId: string, endpoint: string): Promise<number> {
        const result = await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })
        return result.count
    }

    async deleteSubscriptionById(id: string) {
        await prisma.pushSubscription.deleteMany({ where: { id } })
    }

    async findSubscriptionsByUserId(userId: string) {
        return prisma.pushSubscription.findMany({ where: { userId } })
    }

    async findUserIdsWithSubscriptions(): Promise<string[]> {
        const rows = await prisma.pushSubscription.findMany({ select: { userId: true }, distinct: ['userId'] })
        return rows.map((r) => r.userId)
    }

    async touchSubscription(id: string, at: Date) {
        await prisma.pushSubscription.updateMany({ where: { id }, data: { lastUsedAt: at } })
    }

    async countLogsSince(userId: string, since: Date, excludeKinds: string[] = []): Promise<number> {
        return prisma.notificationLog.count({
            where: { userId, sentAt: { gte: since }, ...(excludeKinds.length > 0 ? { kind: { notIn: excludeKinds } } : {}) },
        })
    }

    async tryCreateLog(userId: string, kind: string, periodKey: string, at: Date): Promise<boolean> {
        try {
            await prisma.notificationLog.create({ data: { userId, kind, periodKey, sentAt: at } })
            return true
        } catch (error: any) {
            if (error?.code === 'P2002') return false
            throw error
        }
    }

    async deleteLog(userId: string, kind: string, periodKey: string) {
        await prisma.notificationLog.deleteMany({ where: { userId, kind, periodKey } })
    }
}
