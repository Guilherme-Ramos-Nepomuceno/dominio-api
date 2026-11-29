import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../config/prisma'
import { ProductEventRepository } from '../../repositories/product-event.repository'
import { RetentionRepository } from '../../repositories/retention.repository'
import { UserRepository } from '../../repositories/user.repository'
import { RetentionService } from '../../services/retention.service'
import { createUser, seedCouple } from './account-fixture'

afterAll(async () => {
    await prisma.$disconnect()
})

const users = new UserRepository()
const events = new ProductEventRepository()
const retention = new RetentionService(new RetentionRepository())
const DAY = 24 * 60 * 60 * 1000

async function closedPlans(userId: string, months: number[]) {
    for (const month of months) {
        await prisma.monthPlan.create({
            data: { userId, year: 2026, month, periodStart: new Date(2026, month - 1, 1), periodEnd: new Date(2026, month, 0), status: 'CLOSED' },
        })
    }
}

// PRD-002, seção 5.8: faxina dos dados que são só histórico.
describe('retenção (banco real)', () => {
    it('apaga eventos com mais de 12 meses e avisos com mais de 90 dias, e mantém o resto', async () => {
        const now = new Date('2026-11-29T12:00:00Z')
        const user = await createUser(prisma)
        const oldEvent = await prisma.productEvent.create({ data: { userId: user.id, name: 'app_opened', createdAt: new Date('2025-11-01T00:00:00Z') } })
        const recentEvent = await prisma.productEvent.create({ data: { userId: user.id, name: 'app_opened', createdAt: new Date('2026-01-01T00:00:00Z') } })
        const oldLog = await prisma.notificationLog.create({ data: { userId: user.id, kind: 'weekStart', periodKey: 'a', sentAt: new Date(now.getTime() - 91 * DAY) } })
        const recentLog = await prisma.notificationLog.create({ data: { userId: user.id, kind: 'weekStart', periodKey: 'b', sentAt: new Date(now.getTime() - 89 * DAY) } })

        const result = await retention.run(now)

        expect(result.productEvents).toBeGreaterThanOrEqual(1)
        expect(result.notificationLogs).toBeGreaterThanOrEqual(1)
        expect(await prisma.productEvent.findUnique({ where: { id: oldEvent.id } })).toBeNull()
        expect(await prisma.productEvent.findUnique({ where: { id: recentEvent.id } })).not.toBeNull()
        expect(await prisma.notificationLog.findUnique({ where: { id: oldLog.id } })).toBeNull()
        expect(await prisma.notificationLog.findUnique({ where: { id: recentLog.id } })).not.toBeNull()

        await users.deleteAccount(user.id)
    })
})

// PRD-002, seção 3.1: sinais que decidem abrir a conversa sobre cobrança.
describe('sinais de demanda (banco real)', () => {
    it('conta pessoas que fecharam o 2º mês (na própria conta ou na do casal) e os eventos, sem o admin', async () => {
        const admin = await createUser(prisma)
        const before = await events.demandSignals([admin.email])

        const twoClosed = await createUser(prisma)
        await closedPlans(twoClosed.id, [9, 10])
        const oneClosed = await createUser(prisma)
        await closedPlans(oneClosed.id, [10])
        await closedPlans(admin.id, [9, 10])
        const { a, b, couple } = await seedCouple(prisma)
        await closedPlans(couple.id, [9, 10])

        // "Me avise" da conexão direta: campo durável no usuário (os eventos somem em 12 meses).
        await prisma.user.updateMany({ where: { id: { in: [oneClosed.id, admin.id] } }, data: { bankDirectInterestAt: new Date() } })
        await prisma.productEvent.create({ data: { userId: twoClosed.id, name: 'demo_converted' } })

        const after = await events.demandSignals([admin.email])

        // twoClosed + Ana + Bruno (pela conta do casal); nem o admin, nem a conta do casal em si.
        expect(after.closedSecondMonth - before.closedSecondMonth).toBe(3)
        // oneClosed pediu; o admin não conta.
        expect(after.bankDirectInterest - before.bankDirectInterest).toBe(1)
        expect(after.demoConverted - before.demoConverted).toBe(1)

        for (const user of [admin, twoClosed, oneClosed, a, b]) await users.deleteAccount(user.id)
    })
})
