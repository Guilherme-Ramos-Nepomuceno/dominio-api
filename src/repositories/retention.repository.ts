import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { RetentionCutoffs } from '../utils/retention'
import { DEMO_FAMILY_NAME } from '../utils/demo-data'
import { IRetentionRepository, RetentionPurgeResult } from '../types/protocols/retention-repository.protocol'

@injectable()
export class RetentionRepository implements IRetentionRepository {
    async purge(cutoffs: RetentionCutoffs & { demoAccountsBefore: Date }): Promise<RetentionPurgeResult> {
        const [events, logs, demo] = await prisma.$transaction([
            prisma.productEvent.deleteMany({ where: { createdAt: { lt: cutoffs.productEventsBefore } } }),
            prisma.notificationLog.deleteMany({ where: { sentAt: { lt: cutoffs.notificationLogsBefore } } }),
            // Demo vencido: as três contas (Ana, Bruno e a do casal) somem pelo
            // cascade, e a família fictícia vai junto.
            prisma.user.deleteMany({ where: { isDemo: true, createdAt: { lt: cutoffs.demoAccountsBefore } } }),
            prisma.family.deleteMany({ where: { name: DEMO_FAMILY_NAME, users: { none: {} } } }),
        ])
        return { productEvents: events.count, notificationLogs: logs.count, demoAccounts: demo.count }
    }
}
