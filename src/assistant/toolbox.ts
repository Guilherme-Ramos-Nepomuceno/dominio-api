import { inject, injectable } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { IStatsUseCase } from '../types/usecases/stats.usecase'
import { ITransactionUseCase } from '../types/usecases/transaction.usecase'
import { ICategoryUseCase } from '../types/usecases/category.usecase'
import { ICardUseCase } from '../types/usecases/card.usecase'
import { IPlanUseCase } from '../types/usecases/plan.usecase'
import { IGoalUseCase } from '../types/usecases/goal.usecase'
import { ISavingsUseCase } from '../types/usecases/savings.usecase'
import { IInboxUseCase } from '../types/usecases/inbox.usecase'
import { ICategoryRuleUseCase } from '../types/usecases/category-rule.usecase'
import { ISettingUseCase } from '../types/usecases/setting.usecase'
import { getPeriodKeyForDate, normalizeMonthStartDay, todayInSaoPaulo } from '../utils/plan-period'
import { buildReadTools } from './tools/read-tools'
import { buildWriteTools } from './tools/write-tools'
import { AssistantTool, ToolContext } from './types'

// Registro único das tools, usado pelo chat do app e pelo servidor MCP. A
// lista e a ordem são fixas (o Claude amarra o histórico ao conjunto de tools).
@injectable()
export class AssistantToolbox {
    private readonly tools: AssistantTool[]

    constructor(
        @inject(TOKENS.StatsService) stats: IStatsUseCase,
        @inject(TOKENS.TransactionService) transactions: ITransactionUseCase,
        @inject(TOKENS.CategoryService) categories: ICategoryUseCase,
        @inject(TOKENS.CardService) cards: ICardUseCase,
        @inject(TOKENS.PlanService) plans: IPlanUseCase,
        @inject(TOKENS.GoalService) goals: IGoalUseCase,
        @inject(TOKENS.SavingsService) savings: ISavingsUseCase,
        @inject(TOKENS.InboxService) inbox: IInboxUseCase,
        @inject(TOKENS.CategoryRuleService) rules: ICategoryRuleUseCase,
        @inject(TOKENS.SettingService) private settings: ISettingUseCase,
    ) {
        this.tools = [
            ...buildReadTools({ stats, transactions, categories, cards, plans, goals, savings, inbox }),
            ...buildWriteTools({ transactions, categories, cards, goals, inbox, rules }),
        ]
    }

    all(): AssistantTool[] {
        return this.tools
    }

    find(name: string): AssistantTool | undefined {
        return this.tools.find((tool) => tool.name === name)
    }

    // Contexto das tools para a conta ativa: dia de início do mês e o mês
    // financeiro de hoje (no fuso de São Paulo, como o resto da API).
    async context(accountId: string, baseUserId: string, now: Date = new Date()): Promise<ToolContext> {
        const setting = await this.settings.get(accountId, baseUserId)
        const monthStartDay = normalizeMonthStartDay(setting?.monthStartDay)
        const today = todayInSaoPaulo(now)
        return { accountId, baseUserId, now, monthStartDay, currentPeriod: getPeriodKeyForDate(today, monthStartDay) }
    }
}
