import { injectable, inject } from 'tsyringe'
import { Category, CategoryGroup, MonthPlan, Prisma, Wish } from '@prisma/client'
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
import { ICategoryGroupUseCase } from '../types/usecases/category-group.usecase'
import { IPlanUseCase, PlanDTO, PlanGroupDTO, PlanCategoryDTO, UpdatePlanDTO, GroupKindDTO } from '../types/usecases/plan.usecase'
import { getPlanPeriod, previousMonth, todayInSaoPaulo, endOfDay, toISODate, round2, PlanPeriod } from '../utils/plan-period'
import {
    summarizeExpensesByCategory,
    sumIncome,
    averageVariableSpend,
    computeWishFits,
    UNCATEGORIZED_KEY,
    CategorySpending,
} from '../utils/plan-calculator'
import { toWishDTO } from './wish.service'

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
    categoryGoals: Array<{ categoryId: string; percentage: number }>
    period: PlanPeriod
    today: Date
    // Despesas/receitas do período e dos períodos anteriores (mais recente primeiro).
    periodTransactions: any[]
    previousPeriodsTransactions: any[][]
    // Grupos da conta + grupo efetivo de cada categoria de despesa planejável.
    groups: CategoryGroup[]
    categories: Category[]
    groupIdByCategoryId: Map<string, string>
    plan: MonthPlanWithCategories | null
    previousPlan: MonthPlanWithCategories | null
    hasAnyPlan: boolean
    wishes: Wish[]
}

function decimalOrNull(value: Prisma.Decimal | null | undefined): number | null {
    return value === null || value === undefined ? null : round2(Number(value))
}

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

    private async fetchTransactions(userId: string, personalIds: string[] | null, start: Date, end: Date): Promise<any[]> {
        return personalIds
            ? this.statsRepository.getTransactionsInPeriodForCouple(userId, personalIds, start, end)
            : this.statsRepository.getTransactionsInPeriod(userId, start, end)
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
        const [allTransactions, groupsWithCategories, plan, previousPlan, planCount, wishes] = await Promise.all([
            this.fetchTransactions(userId, personalIds, oldestStart, period.end),
            this.categoryGroupService.ensureDefaultGroups(userId),
            this.planRepository.findPlan(userId, year, month),
            this.planRepository.findPlan(userId, prev.year, prev.month),
            this.planRepository.countPlans(userId),
            this.wishRepository.findByPeriod(userId, year, month, ['OPEN', 'BOUGHT']),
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
            categoryGoals: categoryGoals
                .filter((g) => g && typeof g.categoryId === 'string' && typeof g.percentage === 'number')
                .map((g) => ({ categoryId: g.categoryId, percentage: g.percentage })),
            period,
            today: todayInSaoPaulo(now),
            periodTransactions,
            previousPeriodsTransactions,
            groups,
            categories,
            groupIdByCategoryId,
            plan,
            previousPlan,
            hasAnyPlan: planCount > 0,
            wishes,
        }
    }

    // Monta a resposta do plano (salvo ou proposta) a partir do contexto.
    buildPlan(ctx: PlanContext): PlanDTO {
        const spending = summarizeExpensesByCategory(ctx.periodTransactions, endOfDay(ctx.today))
        const averages = averageVariableSpend(ctx.previousPeriodsTransactions)
        const suggestedBudget = sumIncome(ctx.periodTransactions)
        const empty: CategorySpending = { committed: 0, committedItems: [], spent: 0, spentVariable: 0 }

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
        const freeMargin = round2(
            effectiveBudget - groups.filter((g) => g.kind !== 'WISHES').reduce((sum, g) => sum + g.planned, 0) - uncategorizedSpent,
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
        const ctx = await this.loadContext(userId, year, month, now)
        return this.buildPlan(ctx)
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

        return this.getPlan(userId, year, month, now)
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

        return this.getPlan(userId, year, month, now)
    }
}
