import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { retentionCutoffs } from '../utils/retention'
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
    }

    async runSafe(now: Date = new Date()): Promise<void> {
        try {
            const result = await this.run(now)
            }
        } catch (error: any) {
            console.error('[retention] falha na faxina:', error?.message ?? error)
        }
    }
}
