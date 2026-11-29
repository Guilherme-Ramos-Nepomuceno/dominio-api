import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ProductEventRepository } from '../product-event.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        productEvent: { create: vi.fn(), findMany: vi.fn(), count: vi.fn() },
        transaction: { count: vi.fn() },
        $queryRaw: vi.fn(),
        $executeRaw: vi.fn(),
    },
}))

describe('ProductEventRepository', () => {
    let sut: ProductEventRepository

    beforeEach(() => {
        sut = new ProductEventRepository()
        vi.clearAllMocks()
    })

    // Só grava para conta real (o filtro de demo está no SQL; o teste de
    // integração prova que a conta demo não gera evento).
    it('create grava nome e propriedades com um INSERT condicionado à conta', async () => {
        await sut.create('u1', 'inbox_viewed', { count: 3 })

        const [sql, ...values] = vi.mocked(prisma.$executeRaw).mock.calls[0] as any[]
        expect(sql.join('?')).toContain('NOT u."isDemo"')
        expect(values).toEqual(expect.arrayContaining(['inbox_viewed', '{"count":3}', 'u1']))
    })

    it('list aplica filtros e limite, mais recentes primeiro', async () => {
        const from = new Date('2026-10-01')
        await sut.list({ name: 'app_opened', from, limit: 50 })

        expect(prisma.productEvent.findMany).toHaveBeenCalledWith({
            where: { name: 'app_opened', createdAt: { gte: from } },
            orderBy: { createdAt: 'desc' },
            take: 50,
        })
    })

    it('count filtra por propriedade JSON quando pedido', async () => {
        const since = new Date('2026-10-01')
        await sut.count('pluggy_sync_completed', since, { key: 'auto', equals: true })

        expect(prisma.productEvent.count).toHaveBeenCalledWith({
            where: { name: 'pluggy_sync_completed', createdAt: { gte: since }, properties: { path: ['auto'], equals: true } },
        })
    })

    it('agregados convertem bigint/decimal em number', async () => {
        vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ week: '2026-10-26', active_users: 3n, quick_adds: 2n, inbox_categorized: 5 }] as any)
        expect(await sut.weeklyEventStats(new Date())).toEqual([{ week: '2026-10-26', activeUsers: 3, quickAdds: 2, inboxCategorized: 5 }])

        vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ entered: 4n, within: 3n }] as any)
        expect(await sut.inboxCohort(new Date(), new Date())).toEqual({ entered: 4, categorizedWithin7Days: 3 })

        vi.mocked(prisma.transaction.count).mockResolvedValueOnce(7)
        vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 2n }] as any)
        expect(await sut.inboxSnapshot()).toEqual({ uncategorized: 7, usersWithTransactions: 2 })
    })
})
