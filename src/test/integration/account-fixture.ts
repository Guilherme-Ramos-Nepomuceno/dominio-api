// Fixtures dos testes de integração (banco real, ver vitest.int.config.ts).
// Montam uma conta com dados em TODAS as tabelas ligadas a um usuário, para
// os testes de exclusão provarem que nada fica para trás. Tudo o que nunca
// pode sair na exportação leva o marcador SEGREDO-.
import { randomUUID } from 'node:crypto'
import { Prisma, PrismaClient } from '@prisma/client'

const tag = () => randomUUID().slice(0, 8)

// Quantas linhas cada tabela tem agora. Comparar antes e depois prova que a
// exclusão não deixou nada, inclusive em tabela nova que ninguém lembrou de
// citar no teste.
export async function countAllTables(prisma: PrismaClient): Promise<Record<string, number>> {
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'
        ORDER BY table_name`
    const counts: Record<string, number> = {}
    for (const { table_name } of tables) {
        const [row] = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM "${table_name}"`)
        counts[table_name] = Number(row.n)
    }
    return counts
}

export async function createUser(prisma: PrismaClient, data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
    const t = tag()
    return prisma.user.create({
        data: { email: `int-${t}@teste.dominio.app`, name: `Pessoa ${t}`, passwordHash: `SEGREDO-SENHA-${t}`, ...data },
    })
}

// Uma conta "cheia": tudo o que a pessoa pode ter, inclusive as relações que
// travam a exclusão (lançamento categorizado e reserva ligada a cartão).
export async function seedFullAccount(prisma: PrismaClient, userId: string) {
    const t = tag()
    await prisma.setting.create({ data: { userId } })

    const card = await prisma.card.create({
        data: { userId, name: 'Cartão', bankName: 'banco', lastDigits: '1234', hasCredit: true, hasDebit: true, color: '#000', closingDate: 5, dueDate: 12 },
    })
    const invoice = await prisma.invoice.create({
        data: { cardId: card.id, year: 2026, month: 11, closingDate: new Date('2026-11-05'), dueDate: new Date('2026-11-12') },
    })

    const group = await prisma.categoryGroup.create({
        data: { userId, name: 'Essenciais', kind: 'ESSENTIALS', order: 0, countsInWeeklyLimit: true },
    })
    const category = await prisma.category.create({
        data: { userId, name: 'Mercado', color: '#111', type: 'EXPENSE', groupId: group.id },
    })
    const refund = await prisma.category.create({
        data: { userId, name: 'Estorno', color: '#222', type: 'INCOME', isRefund: true },
    })

    const parent = await prisma.transaction.create({
        data: {
            userId, description: 'Compra parcelada', amount: 300, type: 'EXPENSE', date: new Date('2026-11-10'),
            categoryId: category.id, cardId: card.id, paymentMethod: 'CREDIT', invoiceId: invoice.id,
            installments: 3, currentInstallment: 1, recurrence: 'MONTHLY', merchantKey: 'loja',
        },
    })
    await prisma.transaction.create({
        data: {
            userId, description: 'Compra parcelada 2/3', amount: 100, type: 'EXPENSE', date: new Date('2026-12-10'),
            categoryId: category.id, cardId: card.id, parentId: parent.id, installments: 3, currentInstallment: 2,
        },
    })
    await prisma.transaction.create({
        data: { userId, description: 'Estorno', amount: 50, type: 'INCOME', date: new Date('2026-11-11'), categoryId: refund.id, refundCategoryId: category.id },
    })
    await prisma.transaction.create({
        data: { userId, description: 'Sem categoria', amount: 20, type: 'EXPENSE', date: new Date('2026-11-12'), externalId: `ext-${t}` },
    })

    const goal = await prisma.goal.create({ data: { userId, name: 'Viagem', targetAmount: 5000 } })
    const savings = await prisma.savingsGoal.create({ data: { userId, name: 'Guardado', targetAmount: 0, cardId: card.id } })
    await prisma.goalAllocation.create({ data: { goalId: goal.id, savingsGoalId: savings.id, amount: 100 } })
    await prisma.savingsSource.create({ data: { savingsGoalId: savings.id, name: 'Tesouro Selic', amount: 50 } })
    await prisma.savingsAdjustment.create({ data: { userId, message: 'Resgate no banco', amount: 10 } })

    const connection = await prisma.pluggyConnection.create({
        data: {
            userId, clientIdCiphertext: `SEGREDO-ID-${t}`, clientSecretCiphertext: `SEGREDO-SECRET-${t}`,
            webhookId: `SEGREDO-WEBHOOK-${t}`, webhookSecretHash: `SEGREDO-HASH-${t}`,
        },
    })
    const item = await prisma.pluggyItem.create({ data: { connectionId: connection.id, pluggyItemId: `item-${t}` } })
    const investment = await prisma.pluggyInvestment.create({
        data: { itemId: item.id, pluggyInvestmentId: `inv-${t}`, name: 'CDB', type: 'FIXED_INCOME', balance: 1000, savingsGoalId: savings.id },
    })
    await prisma.investmentAllocation.create({ data: { investmentId: investment.id, savingsGoalId: savings.id, amount: 500 } })
    const mapping = await prisma.pluggyAccountMapping.create({
        data: { itemId: item.id, pluggyAccountId: `acc-${t}`, cardId: card.id, taxNumber: '00000000000', ownerName: 'Pessoa' },
    })
    await prisma.pluggyPendingTransaction.create({
        data: {
            accountMappingId: mapping.id, externalId: `pend-${t}`, date: new Date('2026-11-13'), amount: 10, type: 'EXPENSE',
            originalDescription: 'PADARIA', suggestedDescription: 'Padaria', description: 'Padaria', categoryId: category.id,
        },
    })
    await prisma.pluggyCategoryMap.create({ data: { userId, pluggyCategory: 'Groceries', categoryId: category.id } })
    await prisma.pluggyIgnoredTransaction.create({ data: { userId, externalId: `ign-${t}` } })

    const plan = await prisma.monthPlan.create({
        data: { userId, year: 2026, month: 11, periodStart: new Date('2026-11-01'), periodEnd: new Date('2026-11-30') },
    })
    await prisma.monthPlanCategory.create({ data: { planId: plan.id, categoryId: category.id, plannedVariable: 500 } })
    await prisma.wish.create({ data: { userId, year: 2026, month: 11, name: 'Fone', estimatedAmount: 200, priority: 1, categoryId: category.id } })
    await prisma.weekLeftoverSave.create({
        data: { userId, weekStart: '2026-11-01', weekEnd: '2026-11-07', amount: 30, destination: 'SAVINGS', targetId: savings.id },
    })
    await prisma.categoryRule.create({ data: { userId, merchantKey: 'loja', categoryId: category.id } })

    await prisma.pushSubscription.create({
        data: { userId, endpoint: `https://push.example/SEGREDO-ENDPOINT-${t}`, p256dh: `SEGREDO-P256-${t}`, auth: `SEGREDO-AUTH-${t}`, userAgent: 'Navegador de teste' },
    })
    await prisma.notificationLog.create({ data: { userId, kind: 'weekStart', periodKey: '2026-11-01' } })
    await prisma.productEvent.create({ data: { userId, name: 'app_opened' } })

    await prisma.aiConnection.create({
        data: { userId, provider: 'ANTHROPIC', model: 'claude-opus-5-5', apiKeyCiphertext: `SEGREDO-CHAVE-IA-${t}`, keyHint: 'a1b2', dataConsentAt: new Date() },
    })
    const conversation = await prisma.assistantConversation.create({
        data: {
            ownerId: userId, accountId: userId, provider: 'ANTHROPIC', model: 'claude-opus-5-5', title: 'Quanto gastei?',
            systemPrompt: `SEGREDO-PROMPT-${t}`, messages: [{ role: 'user', content: `SEGREDO-HISTORICO-${t}` }],
            transcript: [{ id: 'u1', role: 'user', text: 'Quanto gastei com mercado?', at: '2026-11-30T12:00:00.000Z' }],
        },
    })
    await prisma.assistantAction.create({ data: { conversationId: conversation.id, toolName: 'criar_lancamento', input: { amount: 10 }, summary: 'Registrar 10' } })
    await prisma.mcpToken.create({
        data: {
            ownerId: userId, accountId: userId, kind: 'OAUTH', name: 'Claude', clientId: `cli-${t}`, scopes: ['dominio:read'],
            accessTokenHash: `SEGREDO-AT-${t}`, refreshTokenHash: `SEGREDO-RT-${t}`, ownerTokenVersion: 0,
            accessExpiresAt: new Date('2099-01-01'),
        },
    })
}

// Casal completo: dois membros, a conta do casal e um convite aceito, com
// dados de verdade na conta do casal.
export async function seedCouple(prisma: PrismaClient) {
    const family = await prisma.family.create({ data: { name: 'Casal' } })
    const a = await createUser(prisma, { familyId: family.id })
    const b = await createUser(prisma, { familyId: family.id })
    const couple = await createUser(prisma, {
        familyId: family.id,
        accountType: 'COUPLE',
        email: `couple-${family.id}@internal.dominio.app`,
    })
    await prisma.familyInvite.create({
        data: {
            familyId: family.id, token: `tok-${tag()}`, status: 'ACCEPTED', expiresAt: new Date('2099-01-01'),
            createdById: a.id, acceptedById: b.id,
        },
    })
    await prisma.coupleSettlement.create({
        data: { familyId: family.id, month: '2026-11', fromUserId: a.id, toUserId: b.id, amount: 100, createdById: a.id },
    })
    await seedFullAccount(prisma, a.id)
    await seedFullAccount(prisma, b.id)
    await seedFullAccount(prisma, couple.id)
    return { family, a, b, couple }
}
