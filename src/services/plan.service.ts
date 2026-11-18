import { injectable, inject } from 'tsyringe'
import { Category, CategoryGroup, MonthPlan, Prisma, WeekLeftoverSave, Wish } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IPlanRepository, MonthPlanWithCategories } from '../types/protocols/plan-repository.protocol'
import { IWishRepository } from '../types/protocols/wish-repository.protocol'
import { IStatsRepository } from '../types/protocols/stats-repository.protocol'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryGroupRepository } from '../types/protocols/category-group-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { IGoalRepository } from '../types/protocols/goal-repository.protocol'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'
import { ICategoryGroupUseCase } from '../types/usecases/category-group.usecase'
import {
    IPlanUseCase,
    PlanDTO,
    PlanGroupDTO,
    PlanCategoryDTO,
    UpdatePlanDTO,
    GroupKindDTO,
    WeekDTO,
    WeekDisabledDTO,
    ClosingSummaryDTO,
    ClosePlanDTO,
    WinsDTO,
    SaveWeekLeftoverDTO,
    WeekSaveDTO,
} from '../types/usecases/plan.usecase'
import { WishDTO } from '../types/usecases/wish.usecase'
import {
    getPlanPeriod,
    previousMonth,
    nextMonth,
    todayInSaoPaulo,
    endOfDay,
    startOfDay,
    addDays,
    daysInclusive,
    parseISODate,
    toISODate,
    round2,
    PlanPeriod,
} from '../utils/plan-period'
import { isPlannableExpense, commitmentKind, asSpending } from '../utils/expense-classification'
import { listPeriodWeeks, findWeek, computeWeekLimit, sumBetween, evaluateCompletedWeeks, WeekBounds, WeekCarryOver } from '../utils/week-calculator'
import { dailySpend, weekPace, projectMonth, periodWeeksOverview, categoryBreakdown } from '../utils/week-insights'
import {
    summarizeExpensesByCategory,
    sumIncome,
    incomeProgress,
    averageVariableSpend,
    computeWishFits,
    UNCATEGORIZED_KEY,
    CategorySpending,
} from '../utils/plan-calculator'
import {
    Win,
    pickWins,
    dayStatuses,
    daysUnderWin,
    weekRecovery,
    weekClosed,
    weekUnderWin,
    weeksStreakWin,
    loggingStreak,
    loggingStreakWin,
    inboxZeroWin,
    categorySavings,
    categoryBelowAverageWin,
    groupStatuses,
    groupUnderWin,
    planConfirmedWin,
    boughtWithinPlan,
    wishBoughtInPlanWin,
    wishNowFitsWin,
    wishProgress,
} from '../utils/wins'
import { toWishDTO } from './wish.service'
import { weekSaveTransactions, savedFromWeeks, weekSaveBlocker, toWeekSaveDTO, isWeekSaveTransaction } from '../utils/week-leftover'

const HISTORY_PERIODS = 3

// Tudo que o cálculo de um plano precisa, carregado uma vez — reaproveitado
// pelo GET, pelo PUT/confirmar (que partem da proposta) e pela semana.
export interface PlanContext {
    userId: string
    year: number
    month: number
    isCouple: boolean
    monthStartDay: number
    firstDayOfWeek: number
    spendingGoal: number
    weekCarryOver: WeekCarryOver
    categoryGoals: Array<{ categoryId: string; percentage: number }>
    period: PlanPeriod
    today: Date
    // Despesas/receitas do período e dos períodos anteriores (mais recente primeiro).
    periodTransactions: any[]
    previousPeriodsTransactions: any[][]
    // Mesma ordem de previousPeriodsTransactions (mais recente primeiro).
    previousPeriods: Array<{ year: number; month: number; period: PlanPeriod }>
    // Grupos da conta + grupo efetivo de cada categoria de despesa planejável.
    groups: CategoryGroup[]
    categories: Category[]
    groupIdByCategoryId: Map<string, string>
    plan: MonthPlanWithCategories | null
    previousPlan: MonthPlanWithCategories | null
    hasAnyPlan: boolean
    wishes: Wish[]
    // Sobras de semana guardadas (deste período e dos anteriores carregados).
    weekSaves: WeekLeftoverSave[]
}

function decimalOrNull(value: Prisma.Decimal | null | undefined): number | null {
    return value === null || value === undefined ? null : round2(Number(value))
}

// Leituras simultâneas do MESMO plano (a tela inicial pede plano, semana e
// conquistas ao mesmo tempo) compartilham uma única montagem do contexto, em
// vez de cada uma refazer as mesmas ~13 consultas. Só enquanto a montagem está
// em andamento — não é cache: terminou, a próxima leitura busca de novo. Fica
// no módulo porque o PlanService é transiente (uma instância por controller).
// Só as leituras usam; quem grava monta o próprio contexto.
const contextsInFlight = new Map<string, { startedAt: number; loading: Promise<PlanContext> }>()
// Só pega carona quem chega junto. Uma leitura antiga e lenta (banco acordando)
// não serve a quem chegou depois — pode ter havido gravação no meio.
const SHARE_WINDOW_MS = 500

@injectable()
export class PlanService implements IPlanUseCase {
    constructor(
        @inject(TOKENS.PlanRepository) private planRepository: IPlanRepository,
        @inject(TOKENS.WishRepository) private wishRepository: IWishRepository,
        @inject(TOKENS.StatsRepository) private statsRepository: IStatsRepository,
        @inject(TOKENS.SettingRepository) private settingRepository: ISettingRepository,
        @inject(TOKENS.CategoryRepository) private categoryRepository: ICategoryRepository,
        @inject(TOKENS.CategoryGroupRepository) private categoryGroupRepository: ICategoryGroupRepository,
        @inject(TOKENS.CategoryGroupService) private categoryGroupService: ICategoryGroupUseCase,
        @inject(TOKENS.UserRepository) private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository) private familyRepository: IFamilyRepository,
        @inject(TOKENS.GoalRepository) private goalRepository: IGoalRepository,
        @inject(TOKENS.SavingsRepository) private savingsRepository: ISavingsRepository,
    ) { }

    // Ver comentário equivalente em transaction.service.ts — a conta do casal
    // agrega os lançamentos "isCasal" das contas pessoais da família.
    private async getPersonalSiblingIds(userId: string): Promise<string[] | null> {
        const user = await this.userRepository.findById(userId)
        if (!user || user.accountType !== 'COUPLE' || !user.familyId) return null

        const family = await this.familyRepository.findFamilyById(user.familyId)
        if (!family) return null

        return family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
    }

    // Estorno já entra como gasto negativo na categoria da compra (asSpending)
    // — plano, semana e média por categoria descontam sem regra própria.
    private async fetchTransactions(userId: string, personalIds: string[] | null, start: Date, end: Date): Promise<any[]> {
        const transactions = personalIds
            ? await this.statsRepository.getTransactionsInPeriodForCouple(userId, personalIds, start, end)
            : await this.statsRepository.getTransactionsInPeriod(userId, start, end)
        return transactions.map(asSpending)
    }

    loadContextShared(userId: string, year: number, month: number, now: Date = new Date()): Promise<PlanContext> {
        const key = `${userId}:${year}:${month}:${toISODate(todayInSaoPaulo(now))}`
        const inFlight = contextsInFlight.get(key)
        if (inFlight && Date.now() - inFlight.startedAt <= SHARE_WINDOW_MS) return inFlight.loading
        const entry = { startedAt: Date.now(), loading: undefined as unknown as Promise<PlanContext> }
        entry.loading = this.loadContext(userId, year, month, now).finally(() => {
            // Só apaga se ainda for a mesma: outra leitura pode ter tomado o lugar.
            if (contextsInFlight.get(key) === entry) contextsInFlight.delete(key)
        })
        contextsInFlight.set(key, entry)
        return entry.loading
    }

    async loadContext(userId: string, year: number, month: number, now: Date = new Date()): Promise<PlanContext> {
        if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 2000 || year > 2100) {
            throw new AppError('Mês inválido', 400)
        }

        const [settings, personalIds] = await Promise.all([
            this.settingRepository.findByUserId(userId),
            this.getPersonalSiblingIds(userId),
        ])
        const monthStartDay = settings?.monthStartDay ?? 1
        const period = getPlanPeriod(year, month, monthStartDay)

        // Os 3 períodos anteriores (média) + o atual, numa consulta só.
        const previousKeys: Array<{ year: number; month: number }> = []
        let cursor = { year, month }
        for (let i = 0; i < HISTORY_PERIODS; i++) {
            cursor = previousMonth(cursor.year, cursor.month)
            previousKeys.push(cursor)
        }
        const previousPeriods = previousKeys.map((k) => getPlanPeriod(k.year, k.month, monthStartDay))
        const oldestStart = previousPeriods[previousPeriods.length - 1].start

        const prev = previousKeys[0]
        const [allTransactions, groupsWithCategories, plan, previousPlan, planCount, wishes, weekSaves] = await Promise.all([
            this.fetchTransactions(userId, personalIds, oldestStart, period.end),
            this.categoryGroupService.ensureDefaultGroups(userId),
            this.planRepository.findPlan(userId, year, month),
            this.planRepository.findPlan(userId, prev.year, prev.month),
            this.planRepository.countPlans(userId),
            this.wishRepository.findByPeriod(userId, year, month, ['OPEN', 'BOUGHT']),
            this.planRepository.findWeekSaves(userId, toISODate(oldestStart)),
        ])

        const inRange = (t: any, p: PlanPeriod) => {
            const time = new Date(t.date).getTime()
            return time >= p.start.getTime() && time <= p.end.getTime()
        }
        const periodTransactions = allTransactions.filter((t) => inRange(t, period))
        const previousPeriodsTransactions = previousPeriods.map((p) => allTransactions.filter((t) => inRange(t, p)))

        // Categorias: as da conta e, na conta do casal, as dos parceiros (as
        // transações "isCasal" agregadas apontam pra categorias pessoais).
        const ownCategories = await this.categoryRepository.findAll(userId)
        const partnerCategories = personalIds ? await this.categoryRepository.findAllByUserIds(personalIds) : []
        const partnerGroups = personalIds ? await this.categoryGroupRepository.findByUserIds(personalIds) : []

        const groups: CategoryGroup[] = groupsWithCategories.map(({ categories: _c, ...g }) => g)
        const ownGroupIds = new Set(groups.map((g) => g.id))
        const groupIdByKind = new Map(groups.map((g) => [g.kind, g.id]))
        const partnerGroupKind = new Map(partnerGroups.map((g) => [g.id, g.kind]))

        // Grupo efetivo: o próprio grupo da categoria; categoria de parceiro
        // vai pro grupo do MESMO tipo na conta do casal; sem grupo nenhum
        // (categoria criada antes dos grupos existirem por outro caminho) cai
        // em Estilo de vida, o grupo genérico.
        const groupIdByCategoryId = new Map<string, string>()
        const categories: Category[] = []
        for (const category of [...ownCategories, ...partnerCategories]) {
            if (category.type !== 'EXPENSE' || category.excludedFromTotals) continue
            let groupId: string | undefined
            if (category.groupId && ownGroupIds.has(category.groupId)) groupId = category.groupId
            else if (category.groupId && partnerGroupKind.has(category.groupId)) groupId = groupIdByKind.get(partnerGroupKind.get(category.groupId)!)
            groupId = groupId ?? groupIdByKind.get('LIFESTYLE')
            if (!groupId) continue
            groupIdByCategoryId.set(category.id, groupId)
            categories.push(category)
        }

        const user = await this.userRepository.findById(userId)
        const categoryGoals = Array.isArray(settings?.categoryGoals) ? (settings!.categoryGoals as any[]) : []

        return {
            userId,
            year,
            month,
            isCouple: user?.accountType === 'COUPLE',
            monthStartDay,
            firstDayOfWeek: settings?.firstDayOfWeek ?? 0,
            spendingGoal: settings ? Number(settings.spendingGoal) : 0,
            weekCarryOver: settings?.weekCarryOver === 'WEEK' ? 'WEEK' : 'MONTH',
            categoryGoals: categoryGoals
                .filter((g) => g && typeof g.categoryId === 'string' && typeof g.percentage === 'number')
                .map((g) => ({ categoryId: g.categoryId, percentage: g.percentage })),
            period,
            today: todayInSaoPaulo(now),
            periodTransactions,
            previousPeriodsTransactions,
            previousPeriods: previousKeys.map((k, i) => ({ ...k, period: previousPeriods[i] })),
            groups,
            categories,
            groupIdByCategoryId,
            plan,
            previousPlan,
            hasAnyPlan: planCount > 0,
            wishes,
            weekSaves,
        }
    }

    // Monta a resposta do plano (salvo ou proposta) a partir do contexto.
    buildPlan(ctx: PlanContext): PlanDTO {
        const spending = summarizeExpensesByCategory(ctx.periodTransactions, endOfDay(ctx.today))
        const averages = averageVariableSpend(ctx.previousPeriodsTransactions)
        const suggestedBudget = sumIncome(ctx.periodTransactions)
        const empty: CategorySpending = { committed: 0, committedItems: [], spent: 0, spentVariable: 0, spentItems: [] }

        const plan = ctx.plan
        const savedEntries = new Map((plan?.categories ?? []).map((c) => [c.categoryId, c]))
        const previousEntries = new Map((ctx.previousPlan?.categories ?? []).map((c) => [c.categoryId, Number(c.plannedVariable)]))
        const goalsByCategory = new Map(ctx.categoryGoals.map((g) => [g.categoryId, g.percentage]))
        const useCategoryGoals = !plan && !ctx.hasAnyPlan && goalsByCategory.size > 0

        // Categoria de parceiro (conta do casal) só aparece se teve movimento
        // ou está no plano — a conta do casal planeja as próprias categorias.
        const ownIds = new Set(ctx.categories.filter((c) => c.userId === ctx.userId).map((c) => c.id))
        const historyIds = new Set<string>()
        for (const txs of [ctx.periodTransactions, ...ctx.previousPeriodsTransactions]) {
            for (const t of txs) if (t.categoryId) historyIds.add(t.categoryId)
        }

        const proposedVariable = (categoryId: string, committed: number): number => {
            if (previousEntries.has(categoryId)) return round2(previousEntries.get(categoryId)!)
            if (useCategoryGoals && goalsByCategory.has(categoryId)) {
                // Meta antiga era % do teto de gastos pra categoria inteira —
                // o variável é o que sobra dela depois do comprometido.
                return round2(Math.max(0, (goalsByCategory.get(categoryId)! / 100) * ctx.spendingGoal - committed))
            }
            return averages.get(categoryId) ?? 0
        }

        const groups: PlanGroupDTO[] = [...ctx.groups]
            .sort((a, b) => a.order - b.order)
            .map((group) => ({
                id: group.id,
                name: group.name,
                kind: group.kind as GroupKindDTO,
                order: group.order,
                countsInWeeklyLimit: group.countsInWeeklyLimit,
                committed: 0,
                plannedVariable: 0,
                planned: 0,
                spent: 0,
                categories: [],
            }))
        const groupById = new Map(groups.map((g) => [g.id, g]))

        for (const category of [...ctx.categories].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))) {
            const group = groupById.get(ctx.groupIdByCategoryId.get(category.id)!)
            if (!group) continue
            if (!ownIds.has(category.id) && !historyIds.has(category.id) && !savedEntries.has(category.id)) continue

            const s = spending.get(category.id) ?? empty
            // Grupo Desejos não tem categorias planejáveis: o planejado dele são
            // os desejos; o gasto em categoria colocada nele só soma no total.
            if (group.kind === 'WISHES') {
                group.spent += s.spent
                continue
            }

            const saved = savedEntries.get(category.id)
            const plannedVariable = plan ? round2(Number(saved?.plannedVariable ?? 0)) : proposedVariable(category.id, s.committed)
            const row: PlanCategoryDTO = {
                categoryId: category.id,
                name: category.name,
                color: category.color,
                icon: category.icon ?? null,
                committed: s.committed,
                committedItems: s.committedItems,
                spentItems: s.spentItems,
                plannedVariable,
                originalPlannedVariable: decimalOrNull(saved?.originalPlannedVariable),
                spent: s.spent,
                spentVariable: s.spentVariable,
                average3m: averages.get(category.id) ?? 0,
            }
            group.categories.push(row)
            group.committed += row.committed
            group.plannedVariable += row.plannedVariable
            group.spent += row.spent
        }

        const isCouple = ctx.isCouple
        const status = plan?.status ?? 'NONE'
        const budgetAmount = plan
            ? decimalOrNull(plan.budgetAmount)
            : round2(suggestedBudget > 0 ? suggestedBudget : ctx.spendingGoal)
        const budgetSource = plan ? plan.budgetSource : suggestedBudget > 0 ? 'INCOME' : 'MANUAL'
        const weeklyLimitEnabled = plan ? plan.weeklyLimitEnabled : !isCouple

        for (const g of groups) {
            g.committed = round2(g.committed)
            g.plannedVariable = round2(g.plannedVariable)
            g.spent = round2(g.spent)
            g.planned = round2(g.committed + g.plannedVariable)
        }

        // Lançamento sem categoria consome a margem livre até ser classificado
        // (aí passa a contar no gasto da categoria/grupo).
        const effectiveBudget = budgetAmount ?? suggestedBudget
        const uncategorizedSpent = (spending.get(UNCATEGORIZED_KEY) ?? empty).spent
        // Sobra de semana mandada para os desejos sai do variável (o limite
        // semanal já a trata como gasta) e entra na margem dos desejos.
        const saved = savedFromWeeks(ctx.weekSaves, ctx.period)
        const freeMargin = round2(
            effectiveBudget - groups.filter((g) => g.kind !== 'WISHES').reduce((sum, g) => sum + g.planned, 0) - uncategorizedSpent + saved.toWishes,
        )

        const wishInputs = ctx.wishes.map((w) => ({
            id: w.id,
            status: w.status,
            priority: w.priority,
            estimatedAmount: Number(w.estimatedAmount),
            actualAmount: w.actualAmount === null ? null : Number(w.actualAmount),
        }))
        const { fits, wishesPlanned } = computeWishFits(wishInputs, freeMargin)
        const wishes = [...ctx.wishes]
            .sort((a, b) => a.priority - b.priority)
            .map((w) => ({ ...toWishDTO(w), ...(fits.get(w.id) ?? { fits: false, missing: 0 }) }))

        const wishesGroup = groups.find((g) => g.kind === 'WISHES')
        if (wishesGroup) {
            wishesGroup.plannedVariable = wishesPlanned
            wishesGroup.planned = wishesPlanned
        }

        return {
            year: ctx.year,
            month: ctx.month,
            periodStart: toISODate(ctx.period.start),
            periodEnd: toISODate(ctx.period.end),
            status,
            budgetAmount,
            budgetSource,
            suggestedBudget,
            income: incomeProgress(ctx.periodTransactions, ctx.today),
            savedFromWeeks: saved,
            weeklyLimitEnabled,
            groups,
            uncategorized: { spent: uncategorizedSpent },
            freeMargin,
            wishes,
            wishesPlanned,
            leftover: round2(freeMargin - wishesPlanned),
        }
    }

    async getPlan(userId: string, year: number, month: number, now: Date = new Date()): Promise<PlanDTO> {
        const ctx = await this.loadContextShared(userId, year, month, now)
        return this.buildPlan(ctx)
    }

    // Depois de gravar: contexto montado do zero. Pegar carona numa leitura
    // que começou antes da gravação devolveria o plano antigo.
    private async getPlanAfterWrite(userId: string, year: number, month: number, now: Date): Promise<PlanDTO> {
        return this.buildPlan(await this.loadContext(userId, year, month, now))
    }

    // Plano salvo, criando a partir da proposta (mesmos valores que a pessoa
    // estava vendo) quando ainda não existe.
    private async ensurePlan(ctx: PlanContext): Promise<MonthPlanWithCategories> {
        if (ctx.plan) return ctx.plan
        const proposal = this.buildPlan(ctx)
        const categories = proposal.groups.flatMap((g) => g.categories.map((c) => ({ categoryId: c.categoryId, plannedVariable: c.plannedVariable })))
        try {
            return await this.planRepository.createPlan(
                {
                    userId: ctx.userId,
                    year: ctx.year,
                    month: ctx.month,
                    periodStart: ctx.period.start,
                    periodEnd: ctx.period.end,
                    // Origem "renda": guarda null pra acompanhar a receita prevista
                    // do período (que muda conforme entram receitas), não uma foto.
                    budgetAmount: proposal.budgetSource === 'INCOME' ? null : proposal.budgetAmount,
                    budgetSource: proposal.budgetSource,
                    status: 'DRAFT',
                    weeklyLimitEnabled: proposal.weeklyLimitEnabled,
                },
                categories,
            )
        } catch (error: any) {
            // Corrida: outra requisição criou o plano no meio — usa o dela.
            if (error?.code === 'P2002') {
                const existing = await this.planRepository.findPlan(ctx.userId, ctx.year, ctx.month)
                if (existing) return existing
            }
            throw error
        }
    }

    private assertNotClosed(plan: MonthPlan | null): void {
        if (plan?.status === 'CLOSED') throw new AppError('Este mês já foi fechado e não pode mais ser alterado', 409)
    }

    async updatePlan(userId: string, year: number, month: number, data: UpdatePlanDTO, now: Date = new Date()): Promise<PlanDTO> {
        const ctx = await this.loadContext(userId, year, month, now)
        this.assertNotClosed(ctx.plan)

        if (data.categories) {
            const allowed = new Set(ctx.categories.map((c) => c.id))
            const invalid = data.categories.filter((c) => !allowed.has(c.categoryId))
            if (invalid.length > 0) throw new AppError('Categoria inválida para o plano (precisa ser uma despesa da conta)', 400)
        }

        const plan = await this.ensurePlan(ctx)

        const update: Prisma.MonthPlanUncheckedUpdateInput = {}
        if (data.budgetSource === 'INCOME') {
            // Voltar pra renda prevista = orçamento acompanha suggestedBudget,
            // mesmo que venha um valor junto (ou nenhum).
            update.budgetAmount = null
            update.budgetSource = 'INCOME'
        } else if (data.budgetAmount !== undefined) {
            update.budgetAmount = data.budgetAmount === null ? null : round2(data.budgetAmount)
            // Sem origem explícita: valor digitado = MANUAL; null = volta pra receita.
            update.budgetSource = data.budgetSource ?? (data.budgetAmount === null ? 'INCOME' : 'MANUAL')
        } else if (data.budgetSource !== undefined) {
            update.budgetSource = data.budgetSource
        }
        if (data.weeklyLimitEnabled !== undefined) update.weeklyLimitEnabled = data.weeklyLimitEnabled
        if (Object.keys(update).length > 0) await this.planRepository.updatePlan(plan.id, update)

        if (data.categories && data.categories.length > 0) {
            await this.planRepository.upsertPlanCategories(
                plan.id,
                data.categories.map((c) => ({ categoryId: c.categoryId, plannedVariable: round2(c.plannedVariable) })),
            )
        }

        return this.getPlanAfterWrite(userId, year, month, now)
    }

    async confirmPlan(userId: string, year: number, month: number, now: Date = new Date()): Promise<PlanDTO> {
        const ctx = await this.loadContext(userId, year, month, now)
        this.assertNotClosed(ctx.plan)
        const plan = await this.ensurePlan(ctx)

        const update: Prisma.MonthPlanUncheckedUpdateInput = { status: 'CONFIRMED' }
        if (!plan.confirmedAt) update.confirmedAt = now
        if (!plan.originalSnapshot) {
            const current = this.buildPlan({ ...ctx, plan })
            update.originalSnapshot = {
                budgetAmount: current.budgetAmount ?? current.suggestedBudget,
                categories: current.groups.flatMap((g) => g.categories.map((c) => ({ categoryId: c.categoryId, plannedVariable: c.plannedVariable }))),
            }
        }
        await this.planRepository.updatePlan(plan.id, update)
        await this.planRepository.fillOriginalPlannedVariable(plan.id)

        return this.getPlanAfterWrite(userId, year, month, now)
    }

    // --- Semana (Fase 3) ---

    // Gasto que conta no limite semanal: despesa não comprometida (o
    // comprometido já está reservado no plano) cuja categoria está num grupo
    // que conta no limite — ou sem categoria (ainda na caixa de entrada).
    // Compra no crédito conta pela data da compra (a própria data do lançamento).
    private weeklyVariableTransactions(ctx: PlanContext, transactions: any[]): any[] {
        const countsByGroup = new Map(ctx.groups.map((g) => [g.id, g.countsInWeeklyLimit]))
        return transactions.filter((t) => {
            if (!isPlannableExpense(t) || commitmentKind(t)) return false
            if (!t.categoryId) return true
            const groupId = ctx.groupIdByCategoryId.get(t.categoryId)
            return groupId ? countsByGroup.get(groupId) === true : true
        })
    }

    // Gasto do limite semanal + as sobras guardadas no período (como gasto do
    // último dia da semana em que foram guardadas).
    private weeklyWithSaves(ctx: PlanContext, transactions: any[], period: PlanPeriod): any[] {
        return [...this.weeklyVariableTransactions(ctx, transactions), ...weekSaveTransactions(ctx.weekSaves, period)]
    }

    // Σ variável planejado dos grupos que contam no limite; sem plano salvo,
    // o teto de gastos antigo (Setting.spendingGoal).
    private variablePlannedFor(ctx: PlanContext, plan: MonthPlanWithCategories | null): number {
        if (!plan) return round2(ctx.spendingGoal)
        const countsByGroup = new Map(ctx.groups.map((g) => [g.id, g.countsInWeeklyLimit]))
        return round2(
            plan.categories.reduce((sum, entry) => {
                const groupId = ctx.groupIdByCategoryId.get(entry.categoryId)
                return groupId && countsByGroup.get(groupId) ? sum + Number(entry.plannedVariable) : sum
            }, 0),
        )
    }

    async getWeek(userId: string, year: number, month: number, date?: string, now: Date = new Date()): Promise<WeekDTO | WeekDisabledDTO> {
        const ctx = await this.loadContextShared(userId, year, month, now)
        return this.buildWeek(ctx, this.resolveReference(ctx, date))
    }

    // Dia de referência da semana: `date` (ou hoje), preso dentro do período.
    private resolveReference(ctx: PlanContext, date?: string): Date {
        let reference = ctx.today
        if (date) {
            const parsed = parseISODate(date)
            if (!parsed) throw new AppError('Data inválida (use YYYY-MM-DD)', 400)
            reference = parsed
        }
        // Data fora do período: usa a ponta mais próxima dele.
        const firstDay = startOfDay(ctx.period.start)
        const lastDay = startOfDay(ctx.period.end)
        if (reference.getTime() < firstDay.getTime()) reference = firstDay
        if (reference.getTime() > lastDay.getTime()) reference = lastDay
        return reference
    }

    private async buildWeek(ctx: PlanContext, reference: Date): Promise<WeekDTO | WeekDisabledDTO> {
        const weeks = listPeriodWeeks(ctx.period, ctx.firstDayOfWeek)
        const week = findWeek(weeks, reference)
        const weekStart = toISODate(week.start)
        const weekEnd = toISODate(week.end)

        const enabled = ctx.plan ? ctx.plan.weeklyLimitEnabled : !ctx.isCouple
        if (!enabled) return { enabled: false, weekStart, weekEnd }

        const variablePlanned = this.variablePlannedFor(ctx, ctx.plan)
        // `weekly` (com as sobras guardadas) move o limite; `spending` (só
        // lançamentos de verdade) vai para a lista, categorias, dias e ritmo.
        const weekly = this.weeklyWithSaves(ctx, ctx.periodTransactions, ctx.period)
        const spending = weekly.filter((t) => !isWeekSaveTransaction(t))
        const savedInPeriod = round2(weekly.filter(isWeekSaveTransaction).reduce((sum, t) => sum + Number(t.amount), 0))
        const savedThisWeek = toWeekSaveDTO(ctx.weekSaves.find((s) => s.weekStart === weekStart))

        const variableSpentBeforeWeek = round2(sumBetween(weekly, ctx.period.start, addDays(week.start, -1)))
        const spentThisWeek = round2(sumBetween(weekly, week.start, reference))
        const limit = computeWeekLimit({ variablePlanned, variableSpentBeforeWeek, week, period: ctx.period, carryOver: ctx.weekCarryOver })
        const available = round2(limit - spentThisWeek)
        const daysLeftInWeek = daysInclusive(reference, week.end)
        const perDayRemaining = round2(Math.max(available, 0) / daysLeftInWeek)

        // Ritmo do período: o variável gasto até hoje, projetado pro período
        // inteiro (misturado ao ritmo do plano enquanto o mês é recente).
        const projection = projectMonth({ transactions: spending, period: ctx.period, reference, variablePlanned: round2(variablePlanned - savedInPeriod) })
        const pace = weekPace({ limit, spentThisWeek, week, reference })

        const weekTransactionsRaw = spending.filter((t) => {
            const time = new Date(t.date).getTime()
            return time >= week.start.getTime() && time <= endOfDay(reference).getTime()
        })
        const periodToDate = spending.filter((t) => new Date(t.date).getTime() <= endOfDay(reference).getTime())
        const plannedByCategory = ctx.plan ? new Map(ctx.plan.categories.map((c) => [c.categoryId, Number(c.plannedVariable)])) : null
        const categories = categoryBreakdown({
            weekTransactions: weekTransactionsRaw,
            periodTransactions: periodToDate,
            categories: new Map(ctx.categories.map((c) => [c.id, { name: c.name, color: c.color ?? null, icon: c.icon ?? null }])),
            plannedByCategory,
        })

        const streak = await this.computeStreak(ctx, weeks, week, variablePlanned, weekly)

        const transactions = weekTransactionsRaw
            .slice()
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .map((t) => ({
                id: t.id,
                description: t.description,
                amount: round2(Number(t.amount)),
                date: new Date(t.date).toISOString(),
                categoryId: t.categoryId ?? null,
            }))

        return {
            enabled: true,
            weekStart,
            weekEnd,
            limit,
            spentThisWeek,
            available,
            perDayRemaining,
            daysLeftInWeek,
            variablePlanned,
            variableSpentBeforeWeek,
            monthPace: { projectedVariableSpend: projection.projectedVariableSpend, projectedDiff: projection.projectedDiff, confidence: projection.confidence },
            streak,
            hasPlan: !!ctx.plan,
            transactions,
            days: dailySpend(spending, week, reference),
            idealPerDay: pace.idealPerDay,
            expectedSpentToDate: pace.expectedSpentToDate,
            paceStatus: pace.paceStatus,
            monthSeries: projection.series,
            weeks: periodWeeksOverview({ weeks, period: ctx.period, variablePlanned, transactions: weekly, reference, carryOver: ctx.weekCarryOver }),
            carryOver: ctx.weekCarryOver,
            categories,
            lastWeek: this.computeLastWeek(ctx, weeks, week, variablePlanned, weekly),
            savedThisWeek,
        }
    }

    // --- Vitórias (reforço positivo) ---

    async getWins(userId: string, year: number, month: number, date?: string, now: Date = new Date()): Promise<WinsDTO> {
        const ctx = await this.loadContextShared(userId, year, month, now)
        const reference = this.resolveReference(ctx, date)
        const referenceISO = toISODate(reference)
        const todayISO = toISODate(ctx.today)

        const LOOKBACK_DAYS = 60
        const personalIds = ctx.isCouple ? await this.getPersonalSiblingIds(userId) : null
        const [week, createdAt, uncategorized, categorizedLast7Days, wishesBoughtThisYear] = await Promise.all([
            this.buildWeek(ctx, reference),
            this.statsRepository.getTransactionCreatedAtSince(userId, personalIds, addDays(ctx.today, -LOOKBACK_DAYS)),
            this.statsRepository.countUncategorized(userId),
            this.statsRepository.countCategorizedSince(userId, addDays(ctx.today, -6)),
            this.wishRepository.countBoughtInYear(userId, year),
        ])
        const plan = this.buildPlan(ctx)

        // --- Semana ---
        let dayStatus: WinsDTO['week']['dayStatus'] = []
        let recovery: WinsDTO['week']['recovery'] = null
        let closed: WinsDTO['week']['weekClosed'] = null
        const weekWins: Array<Win | null> = []
        if (week.enabled) {
            const weekEnd = parseISODate(week.weekEnd)!
            dayStatus = dayStatuses(week.days, week.idealPerDay)
            recovery = weekRecovery({ paceStatus: week.paceStatus, available: week.available, reference, weekEnd })
            const closedNow = weekClosed({ reference, weekEnd, limit: week.limit, spent: week.spentThisWeek })
            closed = closedNow ? { ...closedNow, saved: week.savedThisWeek } : null
            weekWins.push(daysUnderWin(dayStatus, referenceISO))
            const lastWeekLeftover = week.lastWeek && week.lastWeek.hasPlan ? round2(week.lastWeek.limit - week.lastWeek.spent) : null
            // Com sequência ≥ 2, a sequência já carrega a sobra da semana passada.
            const streakWin = weeksStreakWin(week.streak, lastWeekLeftover, week.weekStart)
            weekWins.push(streakWin ?? weekUnderWin(week.lastWeek ? { ...week.lastWeek, weekStart: week.weekStart } : null))
        }
        const createdDays = new Set(createdAt.map((d) => toISODate(todayInSaoPaulo(d))))
        weekWins.push(loggingStreakWin(loggingStreak(createdDays, todayISO), todayISO))
        weekWins.push(inboxZeroWin({ uncategorized, categorizedLast7Days, todayISO }))

        // --- Mês ---
        const totalDays = daysInclusive(ctx.period.start, ctx.period.end)
        const elapsedDays = Math.min(totalDays, Math.max(1, daysInclusive(ctx.period.start, reference)))
        const fraction = totalDays > 0 ? elapsedDays / totalDays : 0

        const wishesGroupId = ctx.groups.find((g) => g.kind === 'WISHES')?.id
        const spending = summarizeExpensesByCategory(ctx.periodTransactions, endOfDay(reference))
        const savings = categorySavings({
            averages: averageVariableSpend(ctx.previousPeriodsTransactions),
            spentVariable: new Map([...spending].map(([id, s]) => [id, s.spentVariable])),
            names: new Map(ctx.categories.filter((c) => ctx.groupIdByCategoryId.get(c.id) !== wishesGroupId).map((c) => [c.id, c.name])),
            elapsedDays,
            totalDays,
        })
        const categoryWin = categoryBelowAverageWin(savings)
        weekWins.push(categoryWin)

        const groupStatus = ctx.plan
            ? groupStatuses(
                  plan.groups.map((g) => ({
                      id: g.id,
                      kind: g.kind,
                      planned: g.planned,
                      plannedVariable: g.plannedVariable,
                      spent: g.spent,
                      spentVariable: round2(g.categories.reduce((sum, c) => sum + c.spentVariable, 0)),
                  })),
                  fraction,
              )
            : []

        const wishInputs = plan.wishes.map((w) => ({
            id: w.id,
            name: w.name,
            status: w.status,
            fits: w.fits,
            priority: w.priority,
            estimatedAmount: Number(w.estimatedAmount),
            actualAmount: w.actualAmount === null ? null : Number(w.actualAmount),
            createdAt: ctx.wishes.find((x) => x.id === w.id)?.createdAt ?? ctx.today,
        }))
        const boughtIds = boughtWithinPlan(wishInputs, plan.freeMargin)
        const periodKey = `${year}-${month}`

        const monthWins: Array<Win | null> = [
            planConfirmedWin(plan.status, periodKey),
            ctx.plan ? groupUnderWin(groupStatus, new Map(plan.groups.map((g) => [g.id, g.name])), fraction) : null,
            wishBoughtInPlanWin(boughtIds, new Map(plan.wishes.map((w) => [w.id, w.name])), periodKey),
            ctx.plan ? wishNowFitsWin(wishInputs, ctx.today) : null,
            categoryWin,
        ]

        // vs mês anterior: variável planejado do grupo (o comprometido do mês
        // passado não fica salvo no plano).
        const vsLastMonth: WinsDTO['month']['vsLastMonth'] = []
        if (ctx.plan && ctx.previousPlan) {
            const previousByGroup = new Map<string, number>()
            for (const entry of ctx.previousPlan.categories) {
                const groupId = ctx.groupIdByCategoryId.get(entry.categoryId)
                if (groupId) previousByGroup.set(groupId, (previousByGroup.get(groupId) ?? 0) + Number(entry.plannedVariable))
            }
            for (const g of plan.groups) {
                if (g.kind === 'WISHES') continue
                vsLastMonth.push({ groupId: g.id, plannedDiff: round2(g.plannedVariable - (previousByGroup.get(g.id) ?? 0)) })
            }
        }

        return {
            week: { dayStatus, wins: pickWins(weekWins), recovery, weekClosed: closed },
            month: {
                wins: pickWins(monthWins),
                groupStatus,
                savingsVsAverage: savings.map(({ categoryId, name, saved }) => ({ categoryId, name, saved })),
                wishProgress: wishProgress(savings, wishInputs),
                wishesBoughtWithinPlan: boughtIds.length,
                wishesBoughtWithinPlanIds: boughtIds,
                wishesBoughtThisYear,
                vsLastMonth,
            },
        }
    }

    // Semana anterior à atual: no próprio período ou a última do anterior
    // (com o plano daquele período). null se o período anterior não teve
    // movimento nenhum (a pessoa ainda não usava o app).
    private computeLastWeek(ctx: PlanContext, weeks: WeekBounds[], currentWeek: WeekBounds, variablePlanned: number, weekly: any[]): { spent: number; limit: number; hasPlan: boolean } | null {
        const completed = evaluateCompletedWeeks({ weeks, period: ctx.period, variablePlanned, transactions: weekly, untilWeekStart: currentWeek.start, carryOver: ctx.weekCarryOver })
        if (completed.length > 0) return { spent: completed[0].spent, limit: completed[0].limit, hasPlan: !!ctx.plan }

        const previous = ctx.previousPeriods[0]
        const transactions = ctx.previousPeriodsTransactions[0] ?? []
        if (!previous || !transactions.some((t) => t.status !== 'CANCELLED')) return null
        const evaluated = evaluateCompletedWeeks({
            weeks: listPeriodWeeks(previous.period, ctx.firstDayOfWeek),
            period: previous.period,
            variablePlanned: this.variablePlannedFor(ctx, ctx.previousPlan),
            transactions: this.weeklyWithSaves(ctx, transactions, previous.period),
            carryOver: ctx.weekCarryOver,
        })
        return evaluated.length > 0 ? { spent: evaluated[0].spent, limit: evaluated[0].limit, hasPlan: !!ctx.previousPlan } : null
    }

    // Semanas completas consecutivas, da mais recente pra trás, com gasto ≤
    // limite — no período atual e nos anteriores já carregados (até 3). Para
    // no primeiro estouro, num período sem movimento nenhum (antes de a pessoa
    // usar o app) ou num período com o limite semanal desligado.
    private async computeStreak(ctx: PlanContext, weeks: WeekBounds[], currentWeek: WeekBounds, variablePlanned: number, weekly: any[]): Promise<number> {
        let streak = 0
        if (!ctx.periodTransactions.some((t) => t.status !== 'CANCELLED')) return streak
        const current = evaluateCompletedWeeks({ weeks, period: ctx.period, variablePlanned, transactions: weekly, untilWeekStart: currentWeek.start, carryOver: ctx.weekCarryOver })
        for (const w of current) {
            if (w.spent > w.limit) return streak
            streak++
        }

        for (const [index, previous] of ctx.previousPeriods.entries()) {
            const transactions = ctx.previousPeriodsTransactions[index] ?? []
            if (!transactions.some((t) => t.status !== 'CANCELLED')) return streak
            const plan = await this.planRepository.findPlan(ctx.userId, previous.year, previous.month)
            const enabled = plan ? plan.weeklyLimitEnabled : !ctx.isCouple
            if (!enabled) return streak

            const evaluated = evaluateCompletedWeeks({
                weeks: listPeriodWeeks(previous.period, ctx.firstDayOfWeek),
                period: previous.period,
                variablePlanned: this.variablePlannedFor(ctx, plan),
                transactions: this.weeklyWithSaves(ctx, transactions, previous.period),
                carryOver: ctx.weekCarryOver,
            })
            for (const w of evaluated) {
                if (w.spent > w.limit) return streak
                streak++
            }
        }
        return streak
    }

    // --- Sobra da semana guardada com um toque ---

    // No último dia da semana, a sobra (limite − gasto) vai para um objetivo,
    // uma reserva ou os desejos do mês. O valor é o que o servidor calcula, não
    // o que a tela mandou. Dali em diante o limite semanal trata o valor como
    // gasto (ver utils/week-leftover.ts).
    async saveWeekLeftover(userId: string, year: number, month: number, data: SaveWeekLeftoverDTO, now: Date = new Date()): Promise<WeekSaveDTO> {
        const ctx = await this.loadContext(userId, year, month, now)
        const week = await this.buildWeek(ctx, this.resolveReference(ctx))
        const leftover = week.enabled ? round2(week.limit - week.spentThisWeek) : 0
        const blocker = weekSaveBlocker({
            planStatus: ctx.plan?.status ?? 'NONE',
            weeklyLimitEnabled: week.enabled,
            today: ctx.today,
            weekEnd: parseISODate(week.weekEnd)!,
            leftover,
            alreadySaved: ctx.weekSaves.some((s) => s.weekStart === week.weekStart),
        })
        if (blocker) throw new AppError(blocker, blocker.includes('já foi guardada') ? 409 : 400)

        let targetName: string | null = null
        if (data.destination === 'GOAL' || data.destination === 'SAVINGS') {
            if (!data.id) throw new AppError(data.destination === 'GOAL' ? 'Escolha o objetivo' : 'Escolha a reserva', 400)
            const target = data.destination === 'GOAL'
                ? await this.goalRepository.findById(data.id)
                : await this.savingsRepository.findById(data.id)
            if (!target || target.userId !== userId) {
                throw new AppError(data.destination === 'GOAL' ? 'Objetivo não encontrado' : 'Reserva não encontrada', 404)
            }
            targetName = target.name
            const currentAmount = round2(Number(target.currentAmount) + leftover)
            if (data.destination === 'GOAL') await this.goalRepository.update(target.id, { currentAmount })
            else await this.savingsRepository.update(target.id, { currentAmount })
        }

        const save = await this.planRepository.createWeekSave({
            userId,
            weekStart: week.weekStart,
            weekEnd: week.weekEnd,
            amount: leftover,
            destination: data.destination,
            targetId: data.id ?? null,
            targetName,
        })
        return toWeekSaveDTO(save)!
    }

    // --- Fechamento (Fase 3) ---

    private summarize(plan: PlanDTO): ClosingSummaryDTO {
        const budgetAmount = round2(plan.budgetAmount ?? plan.suggestedBudget)
        const plannedTotal = round2(plan.groups.reduce((sum, g) => sum + g.planned, 0))
        const spentTotal = round2(plan.groups.reduce((sum, g) => sum + g.spent, 0) + plan.uncategorized.spent)
        // O que já foi guardado em objetivos/reservas durante as semanas não
        // pode ser mandado de novo no fechamento.
        const savedToGoals = plan.savedFromWeeks.toGoals
        return {
            budgetAmount,
            plannedTotal,
            spentTotal,
            adherencePct: plannedTotal > 0 ? round2((spentTotal / plannedTotal) * 100) : 0,
            savedFromWeeks: savedToGoals,
            leftover: round2(budgetAmount - spentTotal - savedToGoals),
        }
    }

    async getClosingSummary(userId: string, year: number, month: number, now: Date = new Date()): Promise<{ summary: ClosingSummaryDTO; pendingWishes: WishDTO[] }> {
        const ctx = await this.loadContextShared(userId, year, month, now)
        const plan = this.buildPlan(ctx)
        return {
            summary: this.summarize(plan),
            pendingWishes: plan.wishes.filter((w) => w.status === 'OPEN').map(({ fits: _f, missing: _m, ...w }) => w),
        }
    }

    async closePlan(userId: string, year: number, month: number, data: ClosePlanDTO, now: Date = new Date()): Promise<PlanDTO & { summary: ClosingSummaryDTO }> {
        const ctx = await this.loadContext(userId, year, month, now)
        this.assertNotClosed(ctx.plan)

        // Todo desejo em aberto precisa de um destino — nada some calado.
        const open = ctx.wishes.filter((w) => w.status === 'OPEN').sort((a, b) => a.priority - b.priority)
        const decisions = new Map(data.wishDecisions.map((d) => [d.wishId, d.decision]))
        const pending = open.filter((w) => !decisions.has(w.id))
        if (pending.length > 0) {
            throw new AppError(`Decida o que fazer com os desejos pendentes: ${pending.map((w) => `${w.name} (${w.id})`).join(', ')}`, 400)
        }
        const openIds = new Set(open.map((w) => w.id))
        if (data.wishDecisions.some((d) => !openIds.has(d.wishId))) {
            throw new AppError('Desejo não encontrado entre os pendentes deste mês', 404)
        }

        // Valida o destino da sobra antes de mexer em qualquer coisa.
        if (data.leftover) {
            if (data.leftover.amount <= 0) throw new AppError('Valor da sobra deve ser maior que zero', 400)
            const target = data.leftover.destination === 'GOAL'
                ? await this.goalRepository.findById(data.leftover.id)
                : await this.savingsRepository.findById(data.leftover.id)
            if (!target || target.userId !== userId) {
                throw new AppError(data.leftover.destination === 'GOAL' ? 'Objetivo não encontrado' : 'Reserva não encontrada', 404)
            }
        }

        const plan = await this.ensurePlan(ctx)
        const next = nextMonth(year, month)
        let nextPriority = (await this.wishRepository.maxPriority(userId, next.year, next.month)) + 1

        // Em ordem de prioridade: os adiados entram no fim da lista do mês
        // seguinte mantendo a ordem relativa entre si.
        for (const wish of open) {
            const decision = decisions.get(wish.id)!
            if (decision === 'NEXT_MONTH') {
                await this.wishRepository.create({
                    userId,
                    year: next.year,
                    month: next.month,
                    name: wish.name,
                    estimatedAmount: wish.estimatedAmount,
                    categoryId: wish.categoryId,
                    priority: nextPriority++,
                    status: 'OPEN',
                    postponedCount: wish.postponedCount + 1,
                    link: wish.link,
                    notes: wish.notes,
                    createdByUserId: wish.createdByUserId,
                })
                await this.wishRepository.update(wish.id, { status: 'POSTPONED' })
            } else if (decision === 'GOAL') {
                const goal = await this.goalRepository.create({ userId, name: wish.name, targetAmount: wish.estimatedAmount, currentAmount: 0 })
                await this.wishRepository.update(wish.id, { status: 'GOAL', goalId: goal.id })
            } else {
                await this.wishRepository.update(wish.id, { status: 'REMOVED' })
            }
        }

        // Sobra: mesmo "adicionar valor" das telas de objetivos/reservas
        // (currentAmount += valor).
        if (data.leftover) {
            const amount = round2(data.leftover.amount)
            if (data.leftover.destination === 'GOAL') {
                const goal = await this.goalRepository.findById(data.leftover.id)
                await this.goalRepository.update(goal!.id, { currentAmount: round2(Number(goal!.currentAmount) + amount) })
            } else {
                const savings = await this.savingsRepository.findById(data.leftover.id)
                await this.savingsRepository.update(savings!.id, { currentAmount: round2(Number(savings!.currentAmount) + amount) })
            }
        }

        await this.planRepository.updatePlan(plan.id, { status: 'CLOSED', closedAt: now })

        const closed = await this.getPlanAfterWrite(userId, year, month, now)
        return { ...closed, summary: this.summarize(closed) }
    }
}
