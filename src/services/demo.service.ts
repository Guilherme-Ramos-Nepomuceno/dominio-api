import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { buildDemoData } from '../utils/demo-data'
import { IDemoRepository } from '../types/protocols/demo-repository.protocol'
import { AuthResponse, IAuthUseCase } from '../types/usecases/auth.usecase'
import { IPlanUseCase } from '../types/usecases/plan.usecase'
import { IDemoUseCase } from '../types/usecases/demo.usecase'

// Vida da conta demo: o token vence e a faxina apaga depois disso (PRD-002, 5.9).
export const DEMO_TTL_MS = 24 * 60 * 60 * 1000
export const DEMO_TOKEN_EXPIRES_IN = '24h'
// Teto de contas demo vivas ao mesmo tempo: protege o banco de um abuso.
export const DEMO_MAX_LIVE = 500

@injectable()
export class DemoService implements IDemoUseCase {
    constructor(
        @inject(TOKENS.DemoRepository) private demoRepository: IDemoRepository,
        @inject(TOKENS.PlanService) private planService: Pick<IPlanUseCase, 'updatePlan' | 'confirmPlan' | 'closePlan'>,
        @inject(TOKENS.AuthService) private authService: Pick<IAuthUseCase, 'issueSession'>,
    ) { }

    async start(now: Date = new Date()): Promise<AuthResponse> {
        const live = await this.demoRepository.countLiveSince(new Date(now.getTime() - DEMO_TTL_MS))
        if (live >= DEMO_MAX_LIVE) throw new AppError('O demo está cheio agora. Tente de novo daqui a pouco.', 503)

        const data = buildDemoData(now)
        const ids = await this.demoRepository.create(data)

        // O plano passa pelas regras do app: foto do plano ao confirmar e
        // fechamento de verdade no mês anterior.
        for (const plan of data.plans) {
            const userId = ids.userIds[plan.account]
            const categories = Object.entries(plan.planned).map(([name, plannedVariable]) => ({ categoryId: ids.categoryId(plan.account, name), plannedVariable }))
            await this.planService.updatePlan(userId, plan.year, plan.month, { categories }, now)
            await this.planService.confirmPlan(userId, plan.year, plan.month, now)
            if (plan.close) await this.planService.closePlan(userId, plan.year, plan.month, { wishDecisions: [] }, now)
        }

        const ana = await this.demoRepository.findSessionUser(ids.userIds.ana)
        return this.authService.issueSession(ana, DEMO_TOKEN_EXPIRES_IN)
    }
}
