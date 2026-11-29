import { injectable } from 'tsyringe'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma'
import { DEFAULT_CATEGORIES } from '../utils/default-categories'
import { DEFAULT_GROUPS, defaultKindForCategoryName } from '../utils/category-groups'
import { normalizeMerchantKey } from '../utils/merchant-key'
import { DemoAccount, DemoData, DEMO_FAMILY_NAME } from '../utils/demo-data'
import { DemoAccountIds, IDemoRepository } from '../types/protocols/demo-repository.protocol'

// Senha que não é hash de nada: ninguém entra numa conta demo pelo login.
const NO_PASSWORD = '!demo-sem-senha'
const ACCOUNTS: DemoAccount[] = ['ana', 'bruno', 'couple']

// Grava o demo inteiro numa transação, com inserts em lote e ids gerados
// aqui (as relações já saem prontas). O plano do mês fica para o DemoService,
// que usa o PlanService (as mesmas regras de confirmar e fechar do app).
@injectable()
export class DemoRepository implements IDemoRepository {
    async countLiveSince(since: Date): Promise<number> {
        return prisma.user.count({ where: { isDemo: true, accountType: 'PERSONAL', createdAt: { gte: since } } })
    }

    async create(data: DemoData): Promise<DemoAccountIds> {
        const tag = randomUUID().slice(0, 12)
        const familyId = randomUUID()
        const userIds: Record<DemoAccount, string> = { ana: randomUUID(), bruno: randomUUID(), couple: randomUUID() }

        // Categoria e grupo de cada conta, por nome/tipo (há "Transferência" de receita e de despesa).
        const categoryId = new Map<string, string>()
        const catKey = (account: DemoAccount, name: string, type: 'INCOME' | 'EXPENSE') => `${account}:${type}:${name}`
        const findCategory = (account: DemoAccount, name: string, type: 'INCOME' | 'EXPENSE') =>
            categoryId.get(catKey(account, name, type)) ?? categoryId.get(catKey(account, name, type === 'INCOME' ? 'EXPENSE' : 'INCOME'))!

        const groups: Prisma.CategoryGroupCreateManyInput[] = []
        const categories: Prisma.CategoryCreateManyInput[] = []
        for (const account of ACCOUNTS) {
            const groupIdByKind = new Map<string, string>()
            for (const g of DEFAULT_GROUPS) {
                const id = randomUUID()
                groupIdByKind.set(g.kind, id)
                groups.push({ id, userId: userIds[account], ...g })
            }
            for (const c of DEFAULT_CATEGORIES) {
                const id = randomUUID()
                categoryId.set(catKey(account, c.name, c.type), id)
                const grouped = c.type === 'EXPENSE' && !c.excludedFromTotals
                categories.push({
                    id,
                    userId: userIds[account],
                    name: c.name,
                    type: c.type,
                    color: c.color,
                    icon: c.icon,
                    excludedFromTotals: c.excludedFromTotals ?? false,
                    isRefund: c.isRefund ?? false,
                    groupId: grouped ? groupIdByKind.get(defaultKindForCategoryName(c.name)) : null,
                })
            }
        }

        const cardId = new Map(data.cards.map((c) => [c.key, randomUUID()]))
        const invoiceId = new Map(data.invoices.map((i) => [`${i.card}:${i.year}-${i.month}`, randomUUID()]))
        const txId = new Map(data.transactions.map((t) => [t.key, randomUUID()]))
        const savingsId = new Map(data.savings.map((s) => [`${s.account}:${s.name}`, randomUUID()]))
        const now = new Date()

        const toTransaction = (t: DemoData['transactions'][number]): Prisma.TransactionCreateManyInput => ({
            id: txId.get(t.key)!,
            userId: userIds[t.account],
            description: t.description,
            amount: t.amount,
            type: t.type,
            status: t.status,
            date: t.date,
            recurrence: t.recurrence,
            parentId: t.parentKey ? txId.get(t.parentKey)! : null,
            installments: t.installments ?? null,
            currentInstallment: t.currentInstallment ?? null,
            merchantKey: normalizeMerchantKey(t.description),
            categoryId: t.category ? findCategory(t.account, t.category, t.type) : null,
            categorizedBy: t.category ? 'MANUAL' : null,
            categorizedAt: t.category ? now : null,
            cardId: cardId.get(t.card)!,
            paymentMethod: t.paymentMethod,
            invoiceId: t.invoice ? invoiceId.get(`${t.card}:${t.invoice.year}-${t.invoice.month}`)! : null,
        })

        await prisma.$transaction(async (tx) => {
            await tx.family.create({ data: { id: familyId, name: DEMO_FAMILY_NAME, coupleSplitMode: data.coupleSplitMode } })
            await tx.user.createMany({
                data: ACCOUNTS.map((account) => ({
                    id: userIds[account],
                    email: `demo-${tag}-${account}@demo.dominio.app`,
                    name: data.people[account].name,
                    passwordHash: NO_PASSWORD,
                    accountType: account === 'couple' ? 'COUPLE' : 'PERSONAL',
                    familyId,
                    isDemo: true,
                })),
            })
            await tx.setting.createMany({ data: ACCOUNTS.map((account) => ({ userId: userIds[account] })) })
            await tx.categoryGroup.createMany({ data: groups })
            await tx.category.createMany({ data: categories })
            await tx.card.createMany({
                data: data.cards.map((c) => ({
                    id: cardId.get(c.key)!,
                    userId: userIds[c.account],
                    name: c.name,
                    bankName: c.bankName,
                    lastDigits: c.lastDigits,
                    hasCredit: c.hasCredit,
                    hasDebit: c.hasDebit,
                    kind: c.kind,
                    color: c.color,
                    limit: c.limit ?? null,
                    closingDate: c.closingDate ?? null,
                    dueDate: c.dueDate ?? null,
                })),
            })
            await tx.invoice.createMany({
                data: data.invoices.map((i) => ({
                    id: invoiceId.get(`${i.card}:${i.year}-${i.month}`)!,
                    cardId: cardId.get(i.card)!,
                    year: i.year,
                    month: i.month,
                    closingDate: i.closingDate,
                    dueDate: i.dueDate,
                })),
            })
            // Primeiro as linhas "cabeça", depois as ligadas a elas (parcelas e recorrências).
            await tx.transaction.createMany({ data: data.transactions.filter((t) => !t.parentKey).map(toTransaction) })
            await tx.transaction.createMany({ data: data.transactions.filter((t) => t.parentKey).map(toTransaction) })
            await tx.savingsGoal.createMany({
                data: data.savings.map((s) => ({
                    id: savingsId.get(`${s.account}:${s.name}`)!,
                    userId: userIds[s.account],
                    name: s.name,
                    kind: s.kind,
                    icon: s.icon,
                    targetAmount: s.targetAmount,
                    currentAmount: s.currentAmount,
                    isCasal: s.account === 'couple',
                })),
            })
            await tx.savingsSource.createMany({
                data: data.savings.flatMap((s) =>
                    s.sources.map((source) => ({ savingsGoalId: savingsId.get(`${s.account}:${s.name}`)!, name: source.name, amount: source.amount })),
                ),
            })
            for (const g of data.goals) {
                await tx.goal.create({
                    data: {
                        userId: userIds[g.account],
                        name: g.name,
                        icon: g.icon,
                        targetAmount: g.targetAmount,
                        deadline: g.deadline,
                        allocations: { create: g.allocations.map((a) => ({ savingsGoalId: savingsId.get(`${g.account}:${a.savings}`)!, amount: a.amount })) },
                    },
                })
            }
            await tx.wish.createMany({
                data: data.wishes.map((w) => ({
                    userId: userIds[w.account],
                    year: w.year,
                    month: w.month,
                    name: w.name,
                    estimatedAmount: w.estimatedAmount,
                    priority: w.priority,
                    categoryId: findCategory(w.account, w.category, 'EXPENSE'),
                    createdByUserId: userIds[w.account],
                })),
            })
        }, { timeout: 20_000 })

        return {
            userIds,
            categoryId: (account: DemoAccount, name: string) => findCategory(account, name, 'EXPENSE'),
        }
    }

    async findSessionUser(userId: string) {
        return prisma.user.findUniqueOrThrow({
            where: { id: userId },
            select: { id: true, email: true, name: true, termsVersion: true, tokenVersion: true, isDemo: true },
        })
    }
}
