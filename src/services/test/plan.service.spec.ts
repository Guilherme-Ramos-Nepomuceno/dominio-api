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
    let sut: PlanService

    beforeEach(() => {
        planRepo = {
            findPlan: vi.fn().mockResolvedValue(null),
            countPlans: vi.fn().mockResolvedValue(0),
            createPlan: vi.fn(),
            updatePlan: vi.fn(),
            upsertPlanCategories: vi.fn(),
            fillOriginalPlannedVariable: vi.fn(),
        }
        wishRepo = {
            findByPeriod: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            maxPriority: vi.fn(),
            reorder: vi.fn(),
            findLinkedTransactionIds: vi.fn(),
        }
        statsRepo = {
            getTransactionsInPeriod: vi.fn().mockResolvedValue([]),
            getTransactionsInPeriodForCouple: vi.fn().mockResolvedValue([]),
            getAllTransactionsByCard: vi.fn(),
            getCardsByUserId: vi.fn(),
            getSavingsTotals: vi.fn(),
            getSavingsTotalsForCouple: vi.fn(),
            getAccountBalance: vi.fn(),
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
        sut = new PlanService(planRepo, wishRepo, statsRepo, settingRepo, categoryRepo, groupRepo, groupService, userRepo, familyRepo)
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
})
