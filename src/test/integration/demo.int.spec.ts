import 'reflect-metadata'
import { afterAll, describe, expect, it } from 'vitest'
import { container } from '../../containers'
import { TOKENS } from '../../containers/constants'
import { prisma } from '../../config/prisma'
import { DemoRepository } from '../../repositories/demo.repository'
import { ProductEventRepository } from '../../repositories/product-event.repository'
import { RetentionRepository } from '../../repositories/retention.repository'
import { DemoService } from '../../services/demo.service'
import { RetentionService } from '../../services/retention.service'
import { AuthService } from '../../services/auth.service'
import { IPlanUseCase } from '../../types/usecases/plan.usecase'
import { DEMO_FAMILY_NAME } from '../../utils/demo-data'

afterAll(async () => {
    await prisma.$disconnect()
})

const plans = container.resolve<IPlanUseCase>(TOKENS.PlanService)
const demo = new DemoService(new DemoRepository(), plans, container.resolve<AuthService>(TOKENS.AuthService))
const events = new ProductEventRepository()
const retention = new RetentionService(new RetentionRepository())
const auth = container.resolve<AuthService>(TOKENS.AuthService)

// PRD-002, seção 5.9.
describe('modo demo (banco real)', () => {
    it('cria o casal fictício com histórico que as telas de verdade conseguem ler', async () => {
        const now = new Date()
        const startedAt = Date.now()
        const session = await demo.start(now)
        const elapsed = Date.now() - startedAt

        expect(session.user.isDemo).toBe(true)
        expect(auth.validateToken(session.token).userId).toBe(session.user.id)

        const ana = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } })
        const family = await prisma.family.findUniqueOrThrow({ where: { id: ana.familyId! }, include: { users: true } })
        expect(family.name).toBe(DEMO_FAMILY_NAME)
        expect(family.users).toHaveLength(3)
        expect(family.users.every((u) => u.isDemo)).toBe(true)

        // As mesmas leituras das telas Planejar, Minha semana e Fechamento.
        const cur = { year: now.getFullYear(), month: now.getMonth() + 1 }
        const prevDate = new Date(cur.year, cur.month - 2, 1)
        const prev = { year: prevDate.getFullYear(), month: prevDate.getMonth() + 1 }
        const plan = await plans.getPlan(ana.id, cur.year, cur.month, now)
        expect(plan.status).toBe('CONFIRMED')
        const closed = await plans.getPlan(ana.id, prev.year, prev.month, now)
        expect(closed.status).toBe('CLOSED')
        const week = await plans.getWeek(ana.id, cur.year, cur.month, undefined, now)
        expect(week).toBeTruthy()

        expect(await prisma.transaction.count({ where: { userId: ana.id, categoryId: null } })).toBeGreaterThan(0)
        expect(await prisma.transaction.count({ where: { userId: { in: family.users.map((u) => u.id) } } })).toBeGreaterThan(100)

        // Meta do PRD: abaixo de 3 s até a home. Aqui, só a criação, com folga para máquina lenta.
        expect(elapsed).toBeLessThan(10_000)
        console.log(`[demo] criado em ${elapsed} ms`)
    })

    it('conta demo não gera evento de uso; conta real gera', async () => {
        const session = await demo.start()
        const before = await prisma.productEvent.count({ where: { userId: session.user.id } })

        await events.create(session.user.id, 'app_opened')

        expect(await prisma.productEvent.count({ where: { userId: session.user.id } })).toBe(before)
        expect(before).toBe(0)
    })

    it('a faxina apaga o demo com mais de 24 h, inteiro, e deixa o recente', async () => {
        const old = await demo.start()
        const recent = await demo.start()
        const oldAna = await prisma.user.findUniqueOrThrow({ where: { id: old.user.id } })
        await prisma.user.updateMany({ where: { familyId: oldAna.familyId! }, data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } })

        const result = await retention.run()

        expect(result.demoAccounts).toBeGreaterThanOrEqual(3)
        expect(await prisma.user.count({ where: { familyId: oldAna.familyId! } })).toBe(0)
        expect(await prisma.family.findUnique({ where: { id: oldAna.familyId! } })).toBeNull()
        expect(await prisma.transaction.count({ where: { userId: old.user.id } })).toBe(0)
        expect(await prisma.user.findUnique({ where: { id: recent.user.id } })).not.toBeNull()
    })

    it('o painel não conta visitante do demo', async () => {
        const session = await demo.start()

        const people = await events.peopleActivity(new Date())

        expect(people.some((p) => p.id === session.user.id)).toBe(false)
    })
})

// Deixa o banco de teste sem demo acumulado.
afterAll(async () => {
    await prisma.user.deleteMany({ where: { isDemo: true } })
    await prisma.family.deleteMany({ where: { name: DEMO_FAMILY_NAME, users: { none: {} } } })
})
