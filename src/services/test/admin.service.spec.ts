import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AdminService, lastWeekStarts } from '../admin.service'

vi.mock('../../config/env', () => ({
    env: { ADMIN_EMAILS: ['admin@dominio.com'] },
}))

describe('lastWeekStarts', () => {
    it('devolve as segundas-feiras (Brasília) das últimas semanas, da mais antiga pra mais recente', () => {
        // Quinta, 2026-10-29 12:00 UTC (09:00 em Brasília).
        const { keys, since } = lastWeekStarts(3, new Date('2026-10-29T12:00:00Z'))

        expect(keys).toEqual(['2026-10-12', '2026-10-19', '2026-10-26'])
        // Segunda 2026-10-12 00:00 em Brasília = 03:00 UTC.
        expect(since.toISOString()).toBe('2026-10-12T03:00:00.000Z')
    })

    it('segunda 01:00 UTC ainda é domingo em Brasília — pertence à semana anterior', () => {
        const { keys } = lastWeekStarts(1, new Date('2026-10-26T01:00:00Z'))

        expect(keys).toEqual(['2026-10-19'])
    })
})

describe('AdminService', () => {
    let mockUserRepository: any
    let mockEventRepository: any
    let sut: AdminService

    beforeEach(() => {
        mockUserRepository = { findById: vi.fn() }
        mockEventRepository = {
            weeklyEventStats: vi.fn().mockResolvedValue([]),
            weeklyNewUsers: vi.fn().mockResolvedValue([]),
            weeklyTransactionsCreated: vi.fn().mockResolvedValue([]),
            inboxSnapshot: vi.fn().mockResolvedValue({ uncategorized: 0, usersWithTransactions: 0 }),
            inboxCohort: vi.fn().mockResolvedValue({ entered: 0, categorizedWithin7Days: 0 }),
            suggestionAcceptance: vi.fn().mockResolvedValue({ total: 0, accepted: 0 }),
            count: vi.fn().mockResolvedValue(0),
            list: vi.fn(),
        }
        sut = new AdminService(mockUserRepository, mockEventRepository)
    })

    describe('isAdmin', () => {
        it('libera o e-mail da lista gravado já normalizado', async () => {
            mockUserRepository.findById.mockResolvedValueOnce({ id: 'u1', email: 'admin@dominio.com' })
            expect(await sut.isAdmin('u1')).toBe(true)
        })

        // Conta impostora criada antes da normalização do e-mail: mesmo
        // endereço com outra caixa não vira admin.
        it('nega variação de maiúsculas do e-mail de admin', async () => {
            mockUserRepository.findById.mockResolvedValueOnce({ id: 'u9', email: 'ADMIN@dominio.com' })
            expect(await sut.isAdmin('u9')).toBe(false)
        })

        it('nega quem não está na lista ou não existe', async () => {
            mockUserRepository.findById.mockResolvedValueOnce({ id: 'u2', email: 'outro@dominio.com' })
            expect(await sut.isAdmin('u2')).toBe(false)

            mockUserRepository.findById.mockResolvedValueOnce(null)
            expect(await sut.isAdmin('u3')).toBe(false)
        })
    })

    describe('getMetrics', () => {
        const now = new Date('2026-10-29T12:00:00Z')

        it('preenche todas as semanas (com zero quando não há dado) e devolve null sem base pra porcentagem', async () => {
            const result = await sut.getMetrics(2, now)

            expect(result).toEqual({
                weekly: [
                    { weekStart: '2026-10-19', activeUsers: 0, newUsers: 0, transactionsCreated: 0, quickAdds: 0, inboxCategorized: 0 },
                    { weekStart: '2026-10-26', activeUsers: 0, newUsers: 0, transactionsCreated: 0, quickAdds: 0, inboxCategorized: 0 },
                ],
                inbox: { currentUncategorized: 0, avgUncategorizedPerUser: 0, categorizedWithin7DaysPct: null },
                suggestions: { acceptedPct: null },
                pluggy: { syncsLast7Days: 0, autoSyncsLast7Days: 0, skippedLast7Days: 0, failuresLast7Days: 0 },
            })
        })

        it('junta os agregados por semana e calcula médias/porcentagens', async () => {
            mockEventRepository.weeklyEventStats.mockResolvedValueOnce([{ week: '2026-10-26', activeUsers: 4, quickAdds: 9, inboxCategorized: 12 }])
            mockEventRepository.weeklyNewUsers.mockResolvedValueOnce([{ week: '2026-10-19', count: 2 }])
            mockEventRepository.weeklyTransactionsCreated.mockResolvedValueOnce([{ week: '2026-10-26', count: 30 }])
            mockEventRepository.inboxSnapshot.mockResolvedValueOnce({ uncategorized: 10, usersWithTransactions: 3 })
            mockEventRepository.inboxCohort.mockResolvedValueOnce({ entered: 8, categorizedWithin7Days: 6 })
            mockEventRepository.suggestionAcceptance.mockResolvedValueOnce({ total: 3, accepted: 2 })
            mockEventRepository.count.mockImplementation(async (name: string, _since: Date, property?: any) => {
                if (name === 'pluggy_sync_completed') return property ? 2 : 5
                if (name === 'pluggy_sync_skipped') return 7
                if (name === 'pluggy_sync_failed') return 1
                return 0
            })

            const result = await sut.getMetrics(2, now)

            expect(result.weekly).toEqual([
                { weekStart: '2026-10-19', activeUsers: 0, newUsers: 2, transactionsCreated: 0, quickAdds: 0, inboxCategorized: 0 },
                { weekStart: '2026-10-26', activeUsers: 4, newUsers: 0, transactionsCreated: 30, quickAdds: 9, inboxCategorized: 12 },
            ])
            expect(result.inbox).toEqual({ currentUncategorized: 10, avgUncategorizedPerUser: 3.33, categorizedWithin7DaysPct: 75 })
            expect(result.suggestions.acceptedPct).toBe(66.7)
            expect(result.pluggy).toEqual({ syncsLast7Days: 5, autoSyncsLast7Days: 2, skippedLast7Days: 7, failuresLast7Days: 1 })
            expect(mockEventRepository.count).toHaveBeenCalledWith('pluggy_sync_completed', expect.any(Date), { key: 'auto', equals: true })
            // Coorte: criados entre 37 e 7 dias atrás.
            const [from, to] = mockEventRepository.inboxCohort.mock.calls[0]
            expect(now.getTime() - from.getTime()).toBe(37 * 24 * 60 * 60 * 1000)
            expect(now.getTime() - to.getTime()).toBe(7 * 24 * 60 * 60 * 1000)
        })
    })

    it('listEvents serializa a data', async () => {
        const createdAt = new Date('2026-10-29T12:00:00Z')
        mockEventRepository.list.mockResolvedValueOnce([{ id: 'e1', userId: 'u1', name: 'app_opened', properties: null, createdAt }])

        const result = await sut.listEvents({ limit: 10 })

        expect(mockEventRepository.list).toHaveBeenCalledWith({ limit: 10 })
        expect(result).toEqual([{ id: 'e1', userId: 'u1', name: 'app_opened', properties: null, createdAt: createdAt.toISOString() }])
    })
})
