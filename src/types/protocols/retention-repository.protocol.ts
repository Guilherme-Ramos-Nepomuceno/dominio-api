import { RetentionCutoffs } from '../../utils/retention'

export interface RetentionPurgeResult {
    productEvents: number
    notificationLogs: number
    demoAccounts: number
}

export interface IRetentionRepository {
    purge(cutoffs: RetentionCutoffs & { demoAccountsBefore: Date }): Promise<RetentionPurgeResult>
}
