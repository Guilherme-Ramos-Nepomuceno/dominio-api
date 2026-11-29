import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { RetentionCutoffs } from '../utils/retention'
import { IRetentionRepository, RetentionPurgeResult } from '../types/protocols/retention-repository.protocol'

@injectable()
export class RetentionRepository implements IRetentionRepository {
            prisma.productEvent.deleteMany({ where: { createdAt: { lt: cutoffs.productEventsBefore } } }),
            prisma.notificationLog.deleteMany({ where: { sentAt: { lt: cutoffs.notificationLogsBefore } } }),
            // cascade, e a família fictícia vai junto.
        ])
    }
}
