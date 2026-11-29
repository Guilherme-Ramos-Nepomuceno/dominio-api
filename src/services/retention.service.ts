import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { retentionCutoffs } from '../utils/retention'
import { DEMO_TTL_MS } from './demo.service'
import { IRetentionRepository, RetentionPurgeResult } from '../types/protocols/retention-repository.protocol'
import { IRetentionUseCase } from '../types/usecases/retention.usecase'

// Faxina dos dados que são só histórico (PRD-002, 5.8). Roda em cada rodada do
// job de hora em hora (src/server.ts): o delete é por data e idempotente, então
// rodar mais de uma vez por dia só mantém o prazo em dia.
@injectable()
export class RetentionService implements IRetentionUseCase {
    constructor(
        @inject(TOKENS.RetentionRepository)
        private retentionRepository: IRetentionRepository,
    ) { }

    async run(now: Date = new Date()): Promise<RetentionPurgeResult> {
        return this.retentionRepository.purge({ ...retentionCutoffs(now), demoAccountsBefore: new Date(now.getTime() - DEMO_TTL_MS) })
    }

    async runSafe(now: Date = new Date()): Promise<void> {
        try {
            const result = await this.run(now)
            if (result.productEvents > 0 || result.notificationLogs > 0 || result.demoAccounts > 0) {
                console.log(`[retention] eventos=${result.productEvents} avisos=${result.notificationLogs} demo=${result.demoAccounts}`)
            }
        } catch (error: any) {
            console.error('[retention] falha na faxina:', error?.message ?? error)
        }
    }
}
