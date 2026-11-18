import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StatsRepository } from '../stats.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        transaction: {
            findMany: vi.fn(),
            aggregate: vi.fn(),
            groupBy: vi.fn(),
        },
        card: {
            findMany: vi.fn(),
        },
        savingsGoal: {
            aggregate: vi.fn(),
        }
    }
}))

describe('StatsRepository', () => {
    let sut: StatsRepository

    beforeEach(() => {
        sut = new StatsRepository()
        vi.clearAllMocks()
    })

    describe('getTransactionsInPeriod', () => {
        it('should call prisma.transaction.findMany with date range', async () => {
            const mockTransactions = [{ id: 'tx-1' }]
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce(mockTransactions as any)

            const year = 2026
            const month = 3
            const startDate = new Date(year, month - 1, 1)
            const endDate = new Date(year, month, 0, 23, 59, 59, 999)

            const result = await sut.getTransactionsInPeriod('user-id', startDate, endDate)

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: {
                    userId: 'user-id',
                    date: { gte: startDate, lte: endDate },
                },
                include: { category: true, card: true, refundCategory: true },
                orderBy: { date: 'desc' },
            })
            expect(result).toEqual(mockTransactions)
        })
    })

    describe('getCardTransactionsForInvoices', () => {
        it('busca por (dono, cartões) os ligados às faturas + os sem fatura na janela', async () => {
            vi.mocked(prisma.transaction.findMany).mockResolvedValueOnce([{ id: 'tx-1' }] as any)
            const start = new Date(2026, 0, 31)
            const end = new Date(2026, 3, 2)

            const result = await sut.getCardTransactionsForInvoices(
                [{ userId: 'a', cardIds: ['c1', 'c2'] }, { userId: 'b', cardIds: ['c3'] }, { userId: 'c', cardIds: [] }],
                ['inv-1', 'inv-3'],
                start,
                end,
            )

            expect(prisma.transaction.findMany).toHaveBeenCalledWith({
                where: {
                    OR: [{ userId: 'a', cardId: { in: ['c1', 'c2'] } }, { userId: 'b', cardId: { in: ['c3'] } }],
                    AND: [{ OR: [{ invoiceId: { in: ['inv-1', 'inv-3'] } }, { invoiceId: null, date: { gte: start, lt: end } }] }],
                },
                include: { category: true },
                orderBy: [{ date: 'asc' }, { id: 'asc' }],
            })
            expect(result).toEqual([{ id: 'tx-1' }])
        })

        it('sem cartão nenhum não consulta', async () => {
            expect(await sut.getCardTransactionsForInvoices([{ userId: 'a', cardIds: [] }], [], new Date(), new Date())).toEqual([])
            expect(prisma.transaction.findMany).not.toHaveBeenCalled()
        })
    })

    describe('sumPendingExpenseByCards', () => {
        it('soma despesas pendentes por cartão (categoria de despesa, ou sem categoria do tipo despesa)', async () => {
            vi.mocked(prisma.transaction.groupBy).mockResolvedValueOnce([
                { cardId: 'c1', _sum: { amount: 100 } },
                { cardId: 'c2', _sum: { amount: null } },
            ] as any)

            const result = await sut.sumPendingExpenseByCards('user-id', ['c1', 'c2'])

            expect(prisma.transaction.groupBy).toHaveBeenCalledWith({
                by: ['cardId'],
                where: {
                    userId: 'user-id',
                    cardId: { in: ['c1', 'c2'] },
                    status: 'PENDING',
                    OR: [{ category: { type: 'EXPENSE' } }, { categoryId: null, type: 'EXPENSE' }],
                },
                _sum: { amount: true },
            })
            expect(result).toEqual(new Map([['c1', 100], ['c2', 0]]))
        })

        it('sem cartão não consulta', async () => {
            expect(await sut.sumPendingExpenseByCards('user-id', [])).toEqual(new Map())
            expect(prisma.transaction.groupBy).not.toHaveBeenCalled()
        })
    })

    describe('getCardsByUserId', () => {
        it('should call prisma.card.findMany with correct userId', async () => {
            const mockCards = [{ id: 'card-1' }]
            vi.mocked(prisma.card.findMany).mockResolvedValueOnce(mockCards as any)

            const result = await sut.getCardsByUserId('user-id')

            expect(prisma.card.findMany).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                include: { savings: true },
            })
            expect(result).toEqual(mockCards)
        })
    })

    describe('getSavingsTotals', () => {
        it('should aggregate currentAmount for user savings', async () => {
            vi.mocked(prisma.savingsGoal.aggregate).mockResolvedValueOnce({
                _sum: { currentAmount: 1500 }
            } as any)

            const result = await sut.getSavingsTotals('user-id')

            expect(prisma.savingsGoal.aggregate).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                _sum: { currentAmount: true },
            })
            expect(result).toBe(1500)
        })

        it('should return 0 if null', async () => {
            vi.mocked(prisma.savingsGoal.aggregate).mockResolvedValueOnce({
                _sum: { currentAmount: null }
            } as any)

            const result = await sut.getSavingsTotals('user-id')
            expect(result).toBe(0)
        })
    })

    describe('getAccountBalances', () => {
        it('saldo pago por conta = receitas − despesas, em 2 consultas pra todas as contas', async () => {
            vi.mocked(prisma.transaction.groupBy)
                .mockResolvedValueOnce([{ cardId: 'c1', _sum: { amount: 5000 } }] as any) // INCOME
                .mockResolvedValueOnce([{ cardId: 'c1', _sum: { amount: 2000 } }, { cardId: 'c2', _sum: { amount: 30 } }] as any) // EXPENSE

            const result = await sut.getAccountBalances('user-id', ['c1', 'c2', 'c3'])

            expect(prisma.transaction.groupBy).toHaveBeenCalledTimes(2)
            expect(prisma.transaction.groupBy).toHaveBeenNthCalledWith(1, {
                by: ['cardId'],
                where: {
                    userId: 'user-id',
                    cardId: { in: ['c1', 'c2', 'c3'] },
                    status: 'PAID',
                    OR: [{ category: { type: 'INCOME' } }, { categoryId: null, type: 'INCOME' }],
                },
                _sum: { amount: true },
            })
            expect(result).toEqual(new Map([['c1', 3000], ['c2', -30], ['c3', 0]]))
        })

        it('sem conta não consulta', async () => {
            expect(await sut.getAccountBalances('user-id', [])).toEqual(new Map())
            expect(prisma.transaction.groupBy).not.toHaveBeenCalled()
        })
    })
})
