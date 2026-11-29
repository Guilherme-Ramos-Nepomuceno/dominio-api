import { RetentionPurgeResult } from '../protocols/retention-repository.protocol'

export interface IRetentionUseCase {
    run(now?: Date): Promise<RetentionPurgeResult>
    // Para o job: nunca lança (uma falha aqui não pode derrubar as notificações).
    runSafe(now?: Date): Promise<void>
}
