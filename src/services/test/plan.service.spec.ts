import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { PlanService } from '../plan.service'
import { IPlanRepository } from '../../types/protocols/plan-repository.protocol'
import { IWishRepository } from '../../types/protocols/wish-repository.protocol'
import { IStatsRepository } from '../../types/protocols/stats-repository.protocol'
import { ISettingRepository } from '../../types/protocols/setting-repository.protocol'
import { ICategoryRepository } from '../../types/protocols/category-repository.protocol'
import { ICategoryGroupRepository } from '../../types/protocols/category-group-repository.protocol'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../../types/protocols/family-repository.protocol'
import { ICategoryGroupUseCase } from '../../types/usecases/category-group.usecase'
import { Prisma } from '@prisma/client'

// "Hoje" = 15/11/2026 no Brasil.
const NOW = new Date(2026, 10, 15, 12)

const groups = [
    { id: 'g-ess', userId: 'user-id', name: 'Essenciais', kind: 'ESSENTIALS', order: 0, countsInWeeklyLimit: true, categories: [] },
    { id: 'g-life', userId: 'user-id', name: 'Estilo de vida', kind: 'LIFESTYLE', order: 1, countsInWeeklyLimit: true, categories: [] },
    { id: 'g-wish', userId: 'user-id', name: 'Desejos', kind: 'WISHES', order: 2, countsInWeeklyLimit: false, categories: [] },
    { id: 'g-fut', userId: 'user-id', name: 'Futuro', kind: 'FUTURE', order: 3, countsInWeeklyLimit: false, categories: [] },
]

const category = (id: string, name: string, groupId: string | null, overrides: any = {}) => ({
    id,
    userId: 'user-id',
    name,
    color: '#111',
    icon: null,
    type: 'EXPENSE',
    excludedFromTotals: false,
    groupId,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
})

const tx = (overrides: any) => ({
    id: overrides.id ?? `tx-${Math.random()}`,
    description: 'Compra',
    amount: 100,
    type: 'EXPENSE',
    status: 'PAID',
    recurrence: 'NONE',
    parentId: null,
    installments: null,
    categoryId: 'c-mercado',
    category: { type: 'EXPENSE', excludedFromTotals: false },
    ...overrides,
})

const personalUser = { id: 'user-id', accountType: 'PERSONAL', familyId: null }

describe('PlanService', () => {
    let planRepo: Mocked<IPlanRepository>
    let wishRepo: Mocked<IWishRepository>
    let statsRepo: Mocked<IStatsRepository>
    let settingRepo: Mocked<ISettingRepository>
    let categoryRepo: Mocked<ICategoryRepository>
    let groupRepo: Mocked<ICategoryGroupRepository>
    let groupService: Mocked<ICategoryGroupUseCase>
    let userRepo: Mocked<IUserRepository>
    let familyRepo: Mocked<IFamilyRepository>
    let goalRepo: any
    let savingsRepo: any
    let sut: PlanService

    beforeEach(() => {
        planRepo = {
            findPlan: vi.fn().mockResolvedValue(null),
            countPlans: vi.fn().mockResolvedValue(0),
            createPlan: vi.fn(),
            updatePlan: vi.fn(),
            upsertPlanCategories: vi.fn(),
            fillOriginalPlannedVariable: vi.fn(),
            findWeekSaves: vi.fn().mockResolvedValue([]),
            createWeekSave: vi.fn().mockImplementation(async (data: any) => ({ id: 'save-1', createdAt: new Date(), ...data })),
        }
        wishRepo = {
            findByPeriod: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            maxPriority: vi.fn(),
            reorder: vi.fn(),
            findLinkedTransactionIds: vi.fn(),
            countBoughtInYear: vi.fn().mockResolvedValue(0),
        }
        statsRepo = {
            getTransactionsInPeriod: vi.fn().mockResolvedValue([]),
            getTransactionsInPeriodForCouple: vi.fn().mockResolvedValue([]),
            getAllTransactionsByCard: vi.fn(),
            getCardsByUserId: vi.fn(),
            getSavingsTotals: vi.fn(),
            getSavingsTotalsForCouple: vi.fn(),
            getAccountBalance: vi.fn(),
            getTransactionCreatedAtSince: vi.fn().mockResolvedValue([]),
            countUncategorized: vi.fn().mockResolvedValue(0),
            countCategorizedSince: vi.fn().mockResolvedValue(0),
        }
        settingRepo = {
            findByUserId: vi.fn().mockResolvedValue({ monthStartDay: 1, firstDayOfWeek: 0, spendingGoal: 4000, categoryGoals: null }),
            upsert: vi.fn(),
        }
        categoryRepo = {
            create: vi.fn(),
            findAll: vi.fn().mockResolvedValue([
                category('c-mercado', 'Mercado', 'g-ess'),
                category('c-lazer', 'Lazer', 'g-life'),
                category('c-invest', 'Investimentos', 'g-fut'),
                category('c-velha', 'Antiga sem grupo', null),
                category('c-salario', 'Salário', null, { type: 'INCOME' }),
                category('c-transf', 'Transferência', null, { excludedFromTotals: true }),
            ]),
            findAllByUserIds: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            hasTransactions: vi.fn(),
        }
        groupRepo = {
            findByUserId: vi.fn(),
            findByUserIds: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            createMany: vi.fn(),
            update: vi.fn(),
            assignCategories: vi.fn(),
        }
        groupService = {
            ensureDefaultGroups: vi.fn().mockResolvedValue(groups),
            list: vi.fn(),
            update: vi.fn(),
            assertOwnGroup: vi.fn(),
            defaultGroupIdForNewExpenseCategory: vi.fn(),
        }
        userRepo = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn().mockResolvedValue(personalUser),
            update: vi.fn(),
            delete: vi.fn(),
        }
        familyRepo = {
            createFamily: vi.fn(),
            findFamilyById: vi.fn(),
            countPersonalMembers: vi.fn(),
            findCoupleAccount: vi.fn(),
            createInvite: vi.fn(),
            findPendingInviteByFamilyId: vi.fn(),
            findInviteByToken: vi.fn(),
            updateInvite: vi.fn(),
        }
        goalRepo = { create: vi.fn().mockResolvedValue({ id: 'goal-new' }), findById: vi.fn(), update: vi.fn(), findAll: vi.fn(), delete: vi.fn() }
        savingsRepo = { findById: vi.fn(), update: vi.fn() }
        sut = new PlanService(planRepo, wishRepo, statsRepo, settingRepo, categoryRepo, groupRepo, groupService, userRepo, familyRepo, goalRepo, savingsRepo)
    })

    describe('getPlan — proposta (sem plano salvo)', () => {
        it('com início no dia 1 busca do 1º período anterior até o fim do mês calendário', async () => {
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.periodStart).toBe('2026-11-01')
            expect(plan.periodEnd).toBe('2026-11-30')
            expect(statsRepo.getTransactionsInPeriod).toHaveBeenCalledWith('user-id', new Date(2026, 7, 1), new Date(2026, 10, 30, 23, 59, 59, 999))
        })

        it('mês com início no dia 5: período 05/11 a 04/12 e só os lançamentos dele contam', async () => {
            settingRepo.findByUserId.mockResolvedValue({ monthStartDay: 5, firstDayOfWeek: 0, spendingGoal: 4000, categoryGoals: null } as any)
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce([
                tx({ amount: 80, date: new Date(2026, 10, 4, 12) }), // período de outubro
                tx({ amount: 120, date: new Date(2026, 10, 5, 12) }),
            ])
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.periodStart).toBe('2026-11-05')
            expect(plan.periodEnd).toBe('2026-12-04')
            expect(plan.groups.find((g) => g.kind === 'ESSENTIALS')!.spent).toBe(120)
            // O de 04/11 é o variável do período anterior → média.
            expect(plan.groups[0].categories.find((c) => c.categoryId === 'c-mercado')!.average3m).toBe(80)
        })

        it('monta grupos, comprometido, gasto, receita prevista, margem e status NONE', async () => {
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce([
                tx({ id: 'aluguel', categoryId: 'c-velha', amount: 1500, recurrence: 'MONTHLY', date: new Date(2026, 10, 5, 12), description: 'Aluguel' }),
                tx({ amount: 300, date: new Date(2026, 10, 10, 12) }),
                tx({ amount: 999, status: 'CANCELLED', date: new Date(2026, 10, 10, 12) }),
                tx({ categoryId: 'c-lazer', amount: 200, installments: 4, parentId: 'p', date: new Date(2026, 10, 20, 12) }),
                tx({ categoryId: null, category: null, amount: 45, date: new Date(2026, 10, 11, 12) }),
                tx({ type: 'INCOME', categoryId: 'c-salario', category: { type: 'INCOME' }, amount: 5000, date: new Date(2026, 10, 5, 12) }),
                // Histórico (outubro) pra média.
                tx({ amount: 600, date: new Date(2026, 9, 10, 12) }),
            ])

            const plan = await sut.getPlan('user-id', 2026, 11, NOW)

            expect(plan.status).toBe('NONE')
            expect(plan.suggestedBudget).toBe(5000)
            expect(plan.budgetAmount).toBe(5000)
            expect(plan.budgetSource).toBe('INCOME')
            expect(plan.weeklyLimitEnabled).toBe(true)
            expect(plan.uncategorized.spent).toBe(45)

            const ess = plan.groups.find((g) => g.kind === 'ESSENTIALS')!
            const mercado = ess.categories.find((c) => c.categoryId === 'c-mercado')!
            expect(mercado.spent).toBe(300)
            expect(mercado.spentVariable).toBe(300)
            expect(mercado.average3m).toBe(600)
            expect(mercado.plannedVariable).toBe(600) // sem plano anterior → média

            // Categoria sem grupo cai em Estilo de vida.
            const life = plan.groups.find((g) => g.kind === 'LIFESTYLE')!
            const velha = life.categories.find((c) => c.categoryId === 'c-velha')!
            expect(velha.committed).toBe(1500)
            expect(velha.committedItems[0]).toMatchObject({ transactionId: 'aluguel', kind: 'RECURRING', amount: 1500 })
            const lazer = life.categories.find((c) => c.categoryId === 'c-lazer')!
            expect(lazer.committed).toBe(200)
            expect(lazer.spent).toBe(0) // parcela de 20/11, ainda não aconteceu
            expect(life.committed).toBe(1700)
            expect(life.planned).toBe(1700)

            // Receita e transferência não entram.
            const allIds = plan.groups.flatMap((g) => g.categories.map((c) => c.categoryId))
            expect(allIds).not.toContain('c-salario')
            expect(allIds).not.toContain('c-transf')

            // Grupo Desejos sem categorias planejáveis.
            expect(plan.groups.find((g) => g.kind === 'WISHES')!.categories).toEqual([])

            // 5000 − (600 + 1700 + 0) − 45 sem categoria (consome a margem até ser classificado)
            expect(plan.freeMargin).toBe(2655)
            expect(plan.leftover).toBe(2655)
        })

        it('sem receita no período usa o teto de gastos (spendingGoal) como orçamento', async () => {
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.suggestedBudget).toBe(0)
            expect(plan.budgetAmount).toBe(4000)
            expect(plan.budgetSource).toBe('MANUAL')
        })

        it('usa o variável do plano do mês anterior quando existe', async () => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) =>
                month === 10 ? ({ id: 'prev', categories: [{ categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(750) }] } as any) : null,
            )
            planRepo.countPlans.mockResolvedValue(1)
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.groups[0].categories.find((c) => c.categoryId === 'c-mercado')!.plannedVariable).toBe(750)
        })

        it('primeira vez: converte as metas antigas por categoria (% do teto) em valor', async () => {
            settingRepo.findByUserId.mockResolvedValue({
                monthStartDay: 1,
                firstDayOfWeek: 0,
                spendingGoal: 4000,
                categoryGoals: [{ categoryId: 'c-lazer', percentage: 10 }],
            } as any)
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            const lazer = plan.groups.find((g) => g.kind === 'LIFESTYLE')!.categories.find((c) => c.categoryId === 'c-lazer')!
            expect(lazer.plannedVariable).toBe(400)
        })

        it('desejos: cabem por prioridade na margem livre e entram no grupo Desejos', async () => {
            settingRepo.findByUserId.mockResolvedValue({ monthStartDay: 1, firstDayOfWeek: 0, spendingGoal: 1000, categoryGoals: null } as any)
            wishRepo.findByPeriod.mockResolvedValueOnce([
                { id: 'w1', status: 'OPEN', priority: 0, estimatedAmount: new Prisma.Decimal(600), actualAmount: null, createdAt: new Date(), updatedAt: new Date() },
                { id: 'w2', status: 'OPEN', priority: 1, estimatedAmount: new Prisma.Decimal(500), actualAmount: null, createdAt: new Date(), updatedAt: new Date() },
            ] as any)
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.freeMargin).toBe(1000)
            expect(plan.wishes.map((w) => [w.id, w.fits, w.missing])).toEqual([
                ['w1', true, 0],
                ['w2', false, 100],
            ])
            expect(plan.wishesPlanned).toBe(600)
            expect(plan.leftover).toBe(400)
            expect(plan.groups.find((g) => g.kind === 'WISHES')!.planned).toBe(600)
        })

        it('conta do casal: agrega isCasal dos parceiros e limite semanal começa desligado', async () => {
            userRepo.findById.mockResolvedValue({ id: 'couple-id', accountType: 'COUPLE', familyId: 'fam' } as any)
            familyRepo.findFamilyById.mockResolvedValue({
                id: 'fam',
                users: [
                    { id: 'a', accountType: 'PERSONAL' },
                    { id: 'couple-id', accountType: 'COUPLE' },
                ],
            } as any)
            categoryRepo.findAll.mockResolvedValue([category('c-casa', 'Moradia', 'g-ess', { userId: 'couple-id' })] as any)
            categoryRepo.findAllByUserIds.mockResolvedValue([category('c-a-lazer', 'Lazer da A', 'g-a-life', { userId: 'a' })] as any)
            groupRepo.findByUserIds.mockResolvedValue([{ id: 'g-a-life', userId: 'a', kind: 'LIFESTYLE' }] as any)
            statsRepo.getTransactionsInPeriodForCouple.mockResolvedValueOnce([
                tx({ categoryId: 'c-a-lazer', amount: 90, date: new Date(2026, 10, 3, 12) }),
            ])

            const plan = await sut.getPlan('couple-id', 2026, 11, NOW)

            expect(statsRepo.getTransactionsInPeriodForCouple).toHaveBeenCalledWith('couple-id', ['a'], expect.any(Date), expect.any(Date))
            expect(plan.weeklyLimitEnabled).toBe(false)
            // Categoria da parceira vai pro grupo do mesmo tipo na conta do casal.
            const life = plan.groups.find((g) => g.kind === 'LIFESTYLE')!
            expect(life.categories.map((c) => c.categoryId)).toEqual(['c-a-lazer'])
            expect(life.spent).toBe(90)
        })

        it('mês inválido → 400', async () => {
            await expect(sut.getPlan('user-id', 2026, 13, NOW)).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    describe('updatePlan / confirmPlan', () => {
        const savedPlan = (overrides: any = {}) => ({
            id: 'plan-1',
            userId: 'user-id',
            year: 2026,
            month: 11,
            periodStart: new Date(2026, 10, 1),
            periodEnd: new Date(2026, 10, 30, 23, 59, 59, 999),
            budgetAmount: new Prisma.Decimal(5000),
            budgetSource: 'MANUAL',
            status: 'DRAFT',
            weeklyLimitEnabled: true,
            originalSnapshot: null,
            confirmedAt: null,
            closedAt: null,
            categories: [{ id: 'pc', planId: 'plan-1', categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(500), originalPlannedVariable: null }],
            ...overrides,
        })

        it('plano fechado é imutável (409)', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan({ status: 'CLOSED' }) as any)
            await expect(sut.updatePlan('user-id', 2026, 11, { budgetAmount: 1 }, NOW)).rejects.toMatchObject({ statusCode: 409 })
            await expect(sut.confirmPlan('user-id', 2026, 11, NOW)).rejects.toMatchObject({ statusCode: 409 })
        })

        it('sem plano: cria DRAFT a partir da proposta e aplica as mudanças', async () => {
            planRepo.createPlan.mockResolvedValueOnce(savedPlan() as any)
            await sut.updatePlan('user-id', 2026, 11, { budgetAmount: 4200, categories: [{ categoryId: 'c-lazer', plannedVariable: 300.456 }] }, NOW)

            const [data, categories] = planRepo.createPlan.mock.calls[0]
            expect(data).toMatchObject({ userId: 'user-id', year: 2026, month: 11, status: 'DRAFT', weeklyLimitEnabled: true })
            // Proposta sem receita = teto de gastos, origem MANUAL (valor fixo).
            expect(data).toMatchObject({ budgetAmount: 4000, budgetSource: 'MANUAL' })
            expect(categories.map((c) => c.categoryId).sort()).toEqual(['c-invest', 'c-lazer', 'c-mercado', 'c-velha'])
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', { budgetAmount: 4200, budgetSource: 'MANUAL' })
            expect(planRepo.upsertPlanCategories).toHaveBeenCalledWith('plan-1', [{ categoryId: 'c-lazer', plannedVariable: 300.46 }])
        })

        it('budgetSource INCOME sem budgetAmount volta pra renda prevista (budgetAmount null)', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan() as any)
            await sut.updatePlan('user-id', 2026, 11, { budgetSource: 'INCOME' }, NOW)
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', { budgetAmount: null, budgetSource: 'INCOME' })

            planRepo.updatePlan.mockClear()
            await sut.updatePlan('user-id', 2026, 11, { budgetSource: 'INCOME', budgetAmount: 1234 }, NOW)
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', { budgetAmount: null, budgetSource: 'INCOME' })
        })

        it('plano com origem renda (budgetAmount null) usa a receita prevista como orçamento', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan({ budgetAmount: null, budgetSource: 'INCOME' }) as any)
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce([
                tx({ type: 'INCOME', categoryId: 'c-salario', category: { type: 'INCOME' }, amount: 3000, date: new Date(2026, 10, 5, 12) }),
            ])
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.budgetAmount).toBeNull()
            expect(plan.budgetSource).toBe('INCOME')
            // 3000 − 500 planejado de Mercado
            expect(plan.freeMargin).toBe(2500)
        })

        it('budgetAmount null volta a usar a receita', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan() as any)
            await sut.updatePlan('user-id', 2026, 11, { budgetAmount: null }, NOW)
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', { budgetAmount: null, budgetSource: 'INCOME' })
        })

        it('rejeita categoria que não é despesa planejável da conta', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan() as any)
            await expect(
                sut.updatePlan('user-id', 2026, 11, { categories: [{ categoryId: 'c-salario', plannedVariable: 10 }] }, NOW),
            ).rejects.toMatchObject({ statusCode: 400 })
        })

        it('plano salvo: categoria sem linha no plano tem variável 0 e originalPlannedVariable null', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan() as any)
            const plan = await sut.getPlan('user-id', 2026, 11, NOW)
            expect(plan.status).toBe('DRAFT')
            expect(plan.budgetAmount).toBe(5000)
            const lazer = plan.groups.find((g) => g.kind === 'LIFESTYLE')!.categories.find((c) => c.categoryId === 'c-lazer')!
            expect(lazer.plannedVariable).toBe(0)
            expect(lazer.originalPlannedVariable).toBeNull()
        })

        it('confirmar grava status, data e a foto original (só na primeira vez)', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan() as any)
            await sut.confirmPlan('user-id', 2026, 11, NOW)
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', {
                status: 'CONFIRMED',
                confirmedAt: NOW,
                originalSnapshot: {
                    budgetAmount: 5000,
                    categories: expect.arrayContaining([{ categoryId: 'c-mercado', plannedVariable: 500 }]),
                },
            })
            expect(planRepo.fillOriginalPlannedVariable).toHaveBeenCalledWith('plan-1')
        })

        it('reconfirmar não sobrescreve a foto original', async () => {
            planRepo.findPlan.mockResolvedValue(savedPlan({ status: 'CONFIRMED', confirmedAt: new Date(2026, 10, 2), originalSnapshot: { budgetAmount: 1 } }) as any)
            await sut.confirmPlan('user-id', 2026, 11, NOW)
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', { status: 'CONFIRMED' })
        })
    })

    describe('getWeek', () => {
        const weekPlan = (overrides: any = {}) => ({
            id: 'plan-1',
            status: 'CONFIRMED',
            weeklyLimitEnabled: true,
            budgetAmount: new Prisma.Decimal(6000),
            budgetSource: 'MANUAL',
            categories: [
                { categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(1500), originalPlannedVariable: null },
                { categoryId: 'c-lazer', plannedVariable: new Prisma.Decimal(500), originalPlannedVariable: null },
                // Futuro não conta no limite semanal.
                { categoryId: 'c-invest', plannedVariable: new Prisma.Decimal(300), originalPlannedVariable: null },
            ],
            ...overrides,
        })

        // Exemplo do PRD: R$ 2.000 de variável em novembro/2026 (30 dias,
        // semanas de 7/7/7/9), gastos de 600 / 380 / 400 nas três primeiras.
        const prdTransactions = () => [
            tx({ amount: 600, date: new Date(2026, 10, 3, 12) }),
            tx({ amount: 380, categoryId: 'c-lazer', date: new Date(2026, 10, 10, 12) }),
            tx({ amount: 350, categoryId: 'c-lazer', date: new Date(2026, 10, 16, 12) }),
            tx({ amount: 50, categoryId: null, category: null, date: new Date(2026, 10, 17, 12) }), // sem categoria conta
            tx({ amount: 1500, recurrence: 'MONTHLY', date: new Date(2026, 10, 5, 12) }), // comprometido não conta
            tx({ amount: 999, categoryId: 'c-invest', date: new Date(2026, 10, 6, 12) }), // grupo que não conta
            tx({ amount: 100, date: new Date(2026, 10, 23, 12) }),
        ]

        it('exemplo do PRD: limite da 4ª semana = 620, com ritmo do mês e sequência', async () => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) => (month === 11 ? (weekPlan() as any) : null))
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce(prdTransactions())

            const week = await sut.getWeek('user-id', 2026, 11, '2026-11-25', NOW)
            if (!week.enabled) throw new Error('deveria estar ligado')

            expect(week.weekStart).toBe('2026-11-22')
            expect(week.weekEnd).toBe('2026-11-30')
            expect(week.variablePlanned).toBe(2000)
            expect(week.variableSpentBeforeWeek).toBe(1380)
            expect(week.limit).toBe(620)
            expect(week.spentThisWeek).toBe(100)
            expect(week.available).toBe(520)
            expect(week.daysLeftInWeek).toBe(6)
            expect(week.perDayRemaining).toBe(86.67)
            expect(week.monthPace).toEqual({ projectedVariableSpend: 1776, projectedDiff: 224, confidence: 'HIGH' })
            // Semanas 3 (400 ≤ 446,25) e 2 (380 ≤ 426,09) dentro; a 1ª (600 > 466,67) quebra.
            expect(week.streak).toBe(2)
            expect(week.hasPlan).toBe(true)
            expect(week.transactions.map((t) => t.amount)).toEqual([100])

            // Campos da tela nova.
            expect(week.days.map((d) => [d.date, d.spent, d.isFuture])).toEqual([
                ['2026-11-22', 0, false],
                ['2026-11-23', 100, false],
                ['2026-11-24', 0, false],
                ['2026-11-25', 0, false],
                ['2026-11-26', 0, true],
                ['2026-11-27', 0, true],
                ['2026-11-28', 0, true],
                ['2026-11-29', 0, true],
                ['2026-11-30', 0, true],
            ])
            expect(week.idealPerDay).toBe(68.89)
            expect(week.expectedSpentToDate).toBe(275.56)
            expect(week.paceStatus).toBe('UNDER')
            expect(week.monthSeries).toHaveLength(30)
            expect(week.monthSeries[24]).toMatchObject({ date: '2026-11-25', cumulativeSpent: 1480, projected: 1480 })
            expect(week.monthSeries[29]).toMatchObject({ cumulativeSpent: null, projected: 1776 })
            expect(week.weeks.map((w) => [w.limit, w.spent, w.status])).toEqual([
                [466.67, 600, 'DONE_OVER'],
                [426.09, 380, 'DONE_UNDER'],
                [446.25, 400, 'DONE_UNDER'],
                [620, 100, 'CURRENT'],
            ])
            expect(week.categories).toEqual([
                { categoryId: 'c-mercado', name: 'Mercado', color: '#111', icon: null, spentThisWeek: 100, transactionCount: 1, plannedVariable: 1500, spentInPeriod: 700 },
            ])
            expect(week.lastWeek).toEqual({ spent: 400, limit: 446.25, hasPlan: true })
        })

        it('categorias da semana: sem categoria em linha própria; semana passada vem do período anterior na 1ª semana', async () => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) => (month === 11 ? (weekPlan() as any) : null))
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce([
                tx({ amount: 70, date: new Date(2026, 9, 27, 12) }), // outubro, última semana (25 a 31)
                tx({ amount: 40, categoryId: 'c-lazer', date: new Date(2026, 10, 2, 12) }),
                tx({ amount: 25, categoryId: null, category: null, date: new Date(2026, 10, 2, 12) }),
                tx({ amount: 15, categoryId: null, category: null, date: new Date(2026, 10, 3, 12) }),
                tx({ amount: 30, date: new Date(2026, 10, 3, 12) }),
            ])
            const week: any = await sut.getWeek('user-id', 2026, 11, '2026-11-03', NOW)
            expect(week.categories.map((c: any) => [c.categoryId, c.name, c.spentThisWeek, c.transactionCount, c.plannedVariable])).toEqual([
                ['c-lazer', 'Lazer', 40, 1, 500],
                [null, 'Sem categoria', 40, 2, null],
                ['c-mercado', 'Mercado', 30, 1, 1500],
            ])
            // Outubro sem plano: spendingGoal 4000, nada gasto antes da última
            // semana (25 a 31) → o limite dela era o variável inteiro.
            expect(week.lastWeek).toEqual({ spent: 70, limit: 4000, hasPlan: false })
            // Dia 3: confiança LOW, projeção puxada pelo plano (não "sobra tudo").
            expect(week.monthPace.confidence).toBe('LOW')
        })

        it('limites semana a semana batem com o PRD (466,67 / 426,09 / 446,25)', async () => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) => (month === 11 ? (weekPlan() as any) : null))
            const limits: number[] = []
            for (const date of ['2026-11-01', '2026-11-08', '2026-11-15']) {
                statsRepo.getTransactionsInPeriod.mockResolvedValueOnce(prdTransactions())
                const week: any = await sut.getWeek('user-id', 2026, 11, date, NOW)
                limits.push(week.limit)
            }
            expect(limits).toEqual([466.67, 426.09, 446.25])
        })

        it('sem plano: usa o spendingGoal e hasPlan false; padrão = hoje', async () => {
            const week: any = await sut.getWeek('user-id', 2026, 11, undefined, NOW)
            expect(week.hasPlan).toBe(false)
            expect(week.variablePlanned).toBe(4000)
            expect(week.weekStart).toBe('2026-11-15')
            expect(week.weekEnd).toBe('2026-11-21')
            // 4000 / 16 dias restantes × 7
            expect(week.limit).toBe(1750)
            expect(week.streak).toBe(0)
        })

        it('limite semanal desligado: só enabled + datas da semana', async () => {
            planRepo.findPlan.mockResolvedValue(weekPlan({ weeklyLimitEnabled: false }) as any)
            const week = await sut.getWeek('user-id', 2026, 11, '2026-11-10', NOW)
            expect(week).toEqual({ enabled: false, weekStart: '2026-11-08', weekEnd: '2026-11-14' })
        })

        it('conta do casal sem plano começa com o limite desligado', async () => {
            userRepo.findById.mockResolvedValue({ id: 'couple-id', accountType: 'COUPLE', familyId: null } as any)
            const week = await sut.getWeek('couple-id', 2026, 11, undefined, NOW)
            expect(week.enabled).toBe(false)
        })

        it('mês com início no dia 5 e semana começando na segunda: primeira semana quebrada (qui a dom)', async () => {
            settingRepo.findByUserId.mockResolvedValue({ monthStartDay: 5, firstDayOfWeek: 1, spendingGoal: 3000, categoryGoals: null } as any)
            const week: any = await sut.getWeek('user-id', 2026, 11, '2026-11-06', NOW)
            expect(week.weekStart).toBe('2026-11-05')
            expect(week.weekEnd).toBe('2026-11-08')
            // 3000 / 30 dias (05/11 a 04/12) × 4 dias
            expect(week.limit).toBe(400)
        })

        it('data fora do período usa a ponta mais próxima; data inválida → 400', async () => {
            const week: any = await sut.getWeek('user-id', 2026, 11, '2026-12-10', NOW)
            expect(week.weekEnd).toBe('2026-11-30')
            await expect(sut.getWeek('user-id', 2026, 11, '2026-13-01', NOW)).rejects.toMatchObject({ statusCode: 400 })
        })

        it('sequência continua no período anterior (com movimento) e para no sem movimento', async () => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) => (month === 11 ? (weekPlan() as any) : null))
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce([
                // Outubro: um gasto pequeno — todas as semanas dentro do limite (spendingGoal 4000).
                tx({ amount: 10, date: new Date(2026, 9, 2, 12) }),
                tx({ amount: 10, date: new Date(2026, 10, 2, 12) }),
            ])
            const week: any = await sut.getWeek('user-id', 2026, 11, '2026-11-10', NOW)
            // 1 semana completa em novembro + as 5 de outubro (a 1ª, de qui a sáb, curta); setembro sem movimento para.
            expect(week.streak).toBe(6)
        })
    })

    describe('getWins', () => {
        const winsPlan = (overrides: any = {}) => ({
            id: 'plan-1',
            status: 'CONFIRMED',
            weeklyLimitEnabled: true,
            budgetAmount: new Prisma.Decimal(6000),
            budgetSource: 'MANUAL',
            categories: [
                { categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(1500), originalPlannedVariable: null },
                { categoryId: 'c-lazer', plannedVariable: new Prisma.Decimal(500), originalPlannedVariable: null },
            ],
            ...overrides,
        })

        it('semana e mês a partir de dados reais (hoje = 15/11, domingo)', async () => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) =>
                month === 11 ? (winsPlan() as any) : month === 10 ? (winsPlan({ categories: [{ categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(1650) }] }) as any) : null,
            )
            statsRepo.getTransactionsInPeriod.mockResolvedValueOnce([
                // Outubro: Lazer 600 (média 600 — setembro e agosto sem movimento).
                tx({ amount: 600, categoryId: 'c-lazer', date: new Date(2026, 9, 10, 12) }),
                // Novembro: Mercado 300 até a semana 2; Lazer só 20.
                tx({ amount: 300, date: new Date(2026, 10, 3, 12) }),
                tx({ amount: 20, categoryId: 'c-lazer', date: new Date(2026, 10, 9, 12) }),
            ])
            // Registros nos últimos 4 dias (até ontem) + caixa zerada com categorização recente.
            statsRepo.getTransactionCreatedAtSince.mockResolvedValueOnce([
                new Date(Date.UTC(2026, 10, 11, 15)),
                new Date(Date.UTC(2026, 10, 12, 15)),
                new Date(Date.UTC(2026, 10, 13, 15)),
                new Date(Date.UTC(2026, 10, 14, 15)),
            ])
            statsRepo.countCategorizedSince.mockResolvedValueOnce(2)
            wishRepo.countBoughtInYear.mockResolvedValueOnce(4)

            const wins = await sut.getWins('user-id', 2026, 11, undefined, NOW)

            // Domingo = 1º dia da semana: nada encerrado, nada futuro passado.
            expect(wins.week.dayStatus.map((d) => d.status)).toEqual(['NO_SPEND', 'FUTURE', 'FUTURE', 'FUTURE', 'FUTURE', 'FUTURE', 'FUTURE'])
            expect(wins.week.recovery).toBeNull()
            expect(wins.week.weekClosed).toBeNull()
            const kinds = wins.week.wins.map((w) => w.kind)
            expect(kinds).toContain('WEEKS_STREAK')
            expect(kinds.length).toBeLessThanOrEqual(3)
            // Lazer: média 600 × 15/30 = 300 esperado, 20 gasto → 280 abaixo.
            expect(wins.month.savingsVsAverage).toEqual([{ categoryId: 'c-lazer', name: 'Lazer', saved: 280 }])
            expect(wins.month.wins.map((w) => w.kind)).toEqual(['GROUP_UNDER', 'CATEGORY_BELOW_AVG', 'PLAN_CONFIRMED'])
            expect(wins.month.wins[1].title).toBe('Lazer R$ 280 abaixo da sua média')
            expect(wins.month.groupStatus.find((g) => g.groupId === 'g-life')).toEqual({ groupId: 'g-life', status: 'UNDER', remaining: 480 })
            expect(wins.month.vsLastMonth.find((g) => g.groupId === 'g-ess')).toEqual({ groupId: 'g-ess', plannedDiff: -150 })
            expect(wins.month.wishesBoughtThisYear).toBe(4)
        })

        it('limite desligado: sem faixa de dias, mas vitórias que não dependem do limite continuam', async () => {
            planRepo.findPlan.mockResolvedValue(winsPlan({ weeklyLimitEnabled: false }) as any)
            statsRepo.countCategorizedSince.mockResolvedValueOnce(1)
            const wins = await sut.getWins('user-id', 2026, 11, '2026-11-10', NOW)
            expect(wins.week.dayStatus).toEqual([])
            expect(wins.week.wins.map((w) => w.kind)).toEqual(['INBOX_ZERO'])
        })
    })

    describe('fechamento', () => {
        const wishRow = (id: string, priority: number, overrides: any = {}) => ({
            id,
            userId: 'user-id',
            year: 2026,
            month: 11,
            name: `Desejo ${id}`,
            estimatedAmount: new Prisma.Decimal(100),
            actualAmount: null,
            categoryId: null,
            priority,
            status: 'OPEN',
            postponedCount: 0,
            link: null,
            notes: null,
            transactionId: null,
            goalId: null,
            createdByUserId: 'user-id',
            createdAt: new Date(),
            updatedAt: new Date(),
            ...overrides,
        })
        const saved = { id: 'plan-1', status: 'CONFIRMED', weeklyLimitEnabled: true, budgetAmount: new Prisma.Decimal(3000), budgetSource: 'MANUAL', categories: [{ categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(1000), originalPlannedVariable: null }] }

        it('exige decisão pra todo desejo em aberto (400 listando os pendentes)', async () => {
            planRepo.findPlan.mockResolvedValue(saved as any)
            wishRepo.findByPeriod.mockResolvedValue([wishRow('w1', 0), wishRow('w2', 1)] as any)
            await expect(sut.closePlan('user-id', 2026, 11, { wishDecisions: [{ wishId: 'w1', decision: 'REMOVE' }] }, NOW)).rejects.toMatchObject({
                statusCode: 400,
                message: expect.stringContaining('w2'),
            })
            expect(planRepo.updatePlan).not.toHaveBeenCalled()
        })

        it('aplica as decisões, a sobra no objetivo e fecha o plano', async () => {
            planRepo.findPlan.mockImplementation(async () => saved as any)
            wishRepo.findByPeriod.mockResolvedValue([wishRow('w2', 1), wishRow('w1', 0, { postponedCount: 1 }), wishRow('w3', 2), wishRow('w4', 3)] as any)
            wishRepo.maxPriority.mockResolvedValueOnce(4)
            goalRepo.findById.mockResolvedValue({ id: 'goal-1', userId: 'user-id', currentAmount: new Prisma.Decimal(250) })
            statsRepo.getTransactionsInPeriod.mockResolvedValue([tx({ amount: 800, date: new Date(2026, 10, 3, 12) })])

            const result = await sut.closePlan(
                'user-id',
                2026,
                11,
                {
                    wishDecisions: [
                        { wishId: 'w1', decision: 'NEXT_MONTH' },
                        { wishId: 'w2', decision: 'NEXT_MONTH' },
                        { wishId: 'w3', decision: 'GOAL' },
                        { wishId: 'w4', decision: 'REMOVE' },
                    ],
                    leftover: { destination: 'GOAL', id: 'goal-1', amount: 150 },
                },
                NOW,
            )

            // Adiados vão pro fim da lista de dezembro, mantendo a ordem relativa.
            const copies = wishRepo.create.mock.calls.map((c: any) => c[0])
            expect(copies.map((c: any) => [c.name, c.year, c.month, c.priority, c.postponedCount])).toEqual([
                ['Desejo w1', 2026, 12, 5, 2],
                ['Desejo w2', 2026, 12, 6, 1],
            ])
            expect(wishRepo.update).toHaveBeenCalledWith('w1', { status: 'POSTPONED' })
            expect(goalRepo.create).toHaveBeenCalledWith({ userId: 'user-id', name: 'Desejo w3', targetAmount: new Prisma.Decimal(100), currentAmount: 0 })
            expect(wishRepo.update).toHaveBeenCalledWith('w3', { status: 'GOAL', goalId: 'goal-new' })
            expect(wishRepo.update).toHaveBeenCalledWith('w4', { status: 'REMOVED' })
            expect(goalRepo.update).toHaveBeenCalledWith('goal-1', { currentAmount: 400 })
            expect(planRepo.updatePlan).toHaveBeenCalledWith('plan-1', { status: 'CLOSED', closedAt: NOW })
            expect(result.summary).toEqual({ budgetAmount: 3000, plannedTotal: 1400, spentTotal: 800, adherencePct: 57.14, savedFromWeeks: 0, leftover: 2200 })
        })

        it('sobra numa reserva de outra conta → 404 antes de mexer em qualquer coisa', async () => {
            planRepo.findPlan.mockResolvedValue(saved as any)
            savingsRepo.findById.mockResolvedValue({ id: 's1', userId: 'outro' })
            await expect(sut.closePlan('user-id', 2026, 11, { wishDecisions: [], leftover: { destination: 'SAVINGS', id: 's1', amount: 10 } }, NOW)).rejects.toMatchObject({ statusCode: 404 })
            expect(planRepo.updatePlan).not.toHaveBeenCalled()
        })

        it('sobra na reserva soma no currentAmount', async () => {
            planRepo.findPlan.mockResolvedValue(saved as any)
            savingsRepo.findById.mockResolvedValue({ id: 's1', userId: 'user-id', currentAmount: new Prisma.Decimal(10.5) })
            await sut.closePlan('user-id', 2026, 11, { wishDecisions: [], leftover: { destination: 'SAVINGS', id: 's1', amount: 20.25 } }, NOW)
            expect(savingsRepo.update).toHaveBeenCalledWith('s1', { currentAmount: 30.75 })
        })

        it('não fecha duas vezes (409)', async () => {
            planRepo.findPlan.mockResolvedValue({ ...saved, status: 'CLOSED' } as any)
            await expect(sut.closePlan('user-id', 2026, 11, { wishDecisions: [] }, NOW)).rejects.toMatchObject({ statusCode: 409 })
        })

        it('closing-summary devolve o resumo e os desejos pendentes sem fechar', async () => {
            planRepo.findPlan.mockResolvedValue(saved as any)
            wishRepo.findByPeriod.mockResolvedValue([wishRow('w1', 0), wishRow('w2', 1, { status: 'BOUGHT', actualAmount: new Prisma.Decimal(90) })] as any)
            const result = await sut.getClosingSummary('user-id', 2026, 11, NOW)
            expect(result.pendingWishes.map((w) => w.id)).toEqual(['w1'])
            expect(result.pendingWishes[0]).not.toHaveProperty('fits')
            expect(result.summary.budgetAmount).toBe(3000)
            expect(planRepo.updatePlan).not.toHaveBeenCalled()
        })
    })

    describe('sobra da semana guardada', () => {
        const plan = {
            id: 'plan-1',
            status: 'CONFIRMED',
            weeklyLimitEnabled: true,
            budgetAmount: new Prisma.Decimal(6000),
            budgetSource: 'MANUAL',
            categories: [
                { categoryId: 'c-mercado', plannedVariable: new Prisma.Decimal(1500), originalPlannedVariable: null },
                { categoryId: 'c-lazer', plannedVariable: new Prisma.Decimal(500), originalPlannedVariable: null },
            ],
        }
        // Semana 2 de novembro/2026 (08 a 14): limite 426,09, gasto 380.
        const transactions = () => [
            tx({ amount: 600, date: new Date(2026, 10, 3, 12) }),
            tx({ amount: 380, categoryId: 'c-lazer', date: new Date(2026, 10, 10, 12) }),
        ]
        const lastDayOfWeek2 = new Date(2026, 10, 14, 18)
        const save = (overrides: any = {}) => ({
            id: 'save-1',
            userId: 'user-id',
            weekStart: '2026-11-08',
            weekEnd: '2026-11-14',
            amount: new Prisma.Decimal(46.09),
            destination: 'WISH',
            targetId: null,
            targetName: null,
            createdAt: new Date(),
            ...overrides,
        })

        beforeEach(() => {
            planRepo.findPlan.mockImplementation(async (_u, _y, month) => (month === 11 ? (plan as any) : null))
            statsRepo.getTransactionsInPeriod.mockResolvedValue(transactions())
        })

        it('no último dia, guarda a sobra calculada no servidor no objetivo', async () => {
            goalRepo.findById.mockResolvedValue({ id: 'goal-1', userId: 'user-id', name: 'Viagem', currentAmount: new Prisma.Decimal(100) })

            const result = await sut.saveWeekLeftover('user-id', 2026, 11, { destination: 'GOAL', id: 'goal-1' }, lastDayOfWeek2)

            expect(goalRepo.update).toHaveBeenCalledWith('goal-1', { currentAmount: 146.09 })
            expect(planRepo.createWeekSave).toHaveBeenCalledWith({
                userId: 'user-id',
                weekStart: '2026-11-08',
                weekEnd: '2026-11-14',
                amount: 46.09,
                destination: 'GOAL',
                targetId: 'goal-1',
                targetName: 'Viagem',
            })
            expect(result).toEqual({ amount: 46.09, destination: 'GOAL', targetName: 'Viagem' })
        })

        it('antes do último dia, repetido ou objetivo de outra conta: recusa sem mexer em nada', async () => {
            await expect(sut.saveWeekLeftover('user-id', 2026, 11, { destination: 'WISH' }, new Date(2026, 10, 13, 18))).rejects.toMatchObject({ statusCode: 400 })

            planRepo.findWeekSaves.mockResolvedValueOnce([save()] as any)
            await expect(sut.saveWeekLeftover('user-id', 2026, 11, { destination: 'WISH' }, lastDayOfWeek2)).rejects.toMatchObject({ statusCode: 409 })

            goalRepo.findById.mockResolvedValue({ id: 'goal-x', userId: 'outro', name: 'X', currentAmount: new Prisma.Decimal(0) })
            await expect(sut.saveWeekLeftover('user-id', 2026, 11, { destination: 'GOAL', id: 'goal-x' }, lastDayOfWeek2)).rejects.toMatchObject({ statusCode: 404 })

            expect(goalRepo.update).not.toHaveBeenCalled()
            expect(planRepo.createWeekSave).not.toHaveBeenCalled()
        })

        it('a sobra guardada não engorda a semana seguinte e a semana continua no azul', async () => {
            const nextWeek = new Date(2026, 10, 16, 12)
            const without = await sut.getWeek('user-id', 2026, 11, '2026-11-16', nextWeek)

            planRepo.findWeekSaves.mockResolvedValue([save()] as any)
            const withSave = await sut.getWeek('user-id', 2026, 11, '2026-11-16', nextWeek)
            if (!without.enabled || !withSave.enabled) throw new Error('deveria estar ligado')

            expect(without.limit).toBe(446.25)
            expect(withSave.variableSpentBeforeWeek).toBe(1026.09)
            expect(withSave.limit).toBe(426.09)
            // Semana 2 fechou exatamente no limite: a sequência não quebra.
            expect(withSave.streak).toBe(without.streak)
            // Não aparece como gasto na lista nem nos dias.
            expect(withSave.transactions).toEqual([])
        })

        it('na semana em que foi guardada, aparece como guardada e zera o disponível', async () => {
            planRepo.findWeekSaves.mockResolvedValue([save({ destination: 'GOAL', targetName: 'Viagem' })] as any)
            const week = await sut.getWeek('user-id', 2026, 11, '2026-11-14', lastDayOfWeek2)
            if (!week.enabled) throw new Error('deveria estar ligado')
            expect(week.available).toBe(0)
            expect(week.savedThisWeek).toEqual({ amount: 46.09, destination: 'GOAL', targetName: 'Viagem' })
            expect(week.transactions.map((t) => t.amount)).toEqual([380])
        })

        it('para os desejos, aumenta a margem livre; para objetivos, sai da sobra do fechamento', async () => {
            const before = await sut.getPlan('user-id', 2026, 11, lastDayOfWeek2)
            planRepo.findWeekSaves.mockResolvedValue([save()] as any)
            const after = await sut.getPlan('user-id', 2026, 11, lastDayOfWeek2)
            expect(after.freeMargin).toBe(Math.round((before.freeMargin + 46.09) * 100) / 100)
            expect(after.savedFromWeeks).toEqual({ toWishes: 46.09, toGoals: 0 })

            planRepo.findWeekSaves.mockResolvedValue([save({ destination: 'SAVINGS' })] as any)
            const { summary } = await sut.getClosingSummary('user-id', 2026, 11, lastDayOfWeek2)
            expect(summary.savedFromWeeks).toBe(46.09)
            expect(summary.leftover).toBe(Math.round((6000 - 980 - 46.09) * 100) / 100)
        })
    })

    describe('leituras simultâneas compartilham a montagem do contexto', () => {
        it('plano, semana e conquistas pedidos juntos (tela inicial) montam o contexto uma vez só', async () => {
            await Promise.all([
                sut.getPlan('user-id', 2026, 11, NOW),
                sut.getWeek('user-id', 2026, 11, undefined, NOW),
                sut.getWins('user-id', 2026, 11, undefined, NOW),
            ])
            expect(planRepo.countPlans).toHaveBeenCalledTimes(1)
        })

        it('não é cache: leituras em sequência montam de novo', async () => {
            await sut.getPlan('user-id', 2026, 11, NOW)
            await sut.getPlan('user-id', 2026, 11, NOW)
            expect(planRepo.countPlans).toHaveBeenCalledTimes(2)
        })

        it('mês ou conta diferentes não compartilham', async () => {
            await Promise.all([
                sut.getPlan('user-id', 2026, 11, NOW),
                sut.getPlan('user-id', 2026, 10, NOW),
                sut.getPlan('outra-conta', 2026, 11, NOW),
            ])
            expect(planRepo.countPlans).toHaveBeenCalledTimes(3)
        })

        it('quem grava devolve o plano montado do zero, sem pegar carona numa leitura em andamento', async () => {
            planRepo.createPlan.mockResolvedValueOnce({
                id: 'plan-1', userId: 'user-id', year: 2026, month: 11,
                periodStart: new Date(2026, 10, 1), periodEnd: new Date(2026, 10, 30, 23, 59, 59, 999),
                budgetAmount: new Prisma.Decimal(5000), budgetSource: 'MANUAL', status: 'DRAFT', weeklyLimitEnabled: true,
                originalSnapshot: null, confirmedAt: null, closedAt: null, categories: [],
            } as any)
            await Promise.all([
                sut.getPlan('user-id', 2026, 11, NOW),
                sut.updatePlan('user-id', 2026, 11, { budgetAmount: 4200 }, NOW),
            ])
            // leitura (1) + update antes de gravar (1) + update depois de gravar (1)
            expect(planRepo.countPlans).toHaveBeenCalledTimes(3)
        })

        it('leitura que começou há mais de 500 ms não serve a quem chegou depois', async () => {
            let release!: () => void
            const gate = new Promise<void>((resolve) => { release = resolve })
            const original = settingRepo.findByUserId.getMockImplementation()!
            settingRepo.findByUserId.mockImplementationOnce(async (...args: any[]) => { await gate; return original(...(args as [string])) })
            const nowSpy = vi.spyOn(Date, 'now')
            try {
                nowSpy.mockReturnValue(1_000)
                const slow = sut.getPlan('user-id', 2026, 11, NOW)
                nowSpy.mockReturnValue(1_600)
                const later = sut.getPlan('user-id', 2026, 11, NOW)
                release()
                await Promise.all([slow, later])
                expect(settingRepo.findByUserId).toHaveBeenCalledTimes(2)
            } finally {
                nowSpy.mockRestore()
            }
        })
    })
})
