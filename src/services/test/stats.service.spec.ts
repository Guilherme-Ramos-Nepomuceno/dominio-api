import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { StatsService } from '../stats.service'
import { IStatsRepository } from '../../types/protocols/stats-repository.protocol'
import { ISettingRepository } from '../../types/protocols/setting-repository.protocol'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../../types/protocols/family-repository.protocol'
import { IInvoiceUseCase } from '../../types/usecases/invoice.usecase'
import { User } from '@prisma/client'

const mockDate = new Date()

const mockPersonalUser: User = {
    id: 'user-id',
    email: 'user@test.com',
    name: 'User',
    passwordHash: 'hash',
    createdAt: mockDate,
    updatedAt: mockDate,
    accountType: 'PERSONAL',
    familyId: null,
}

describe('StatsService', () => {
    let mockStatsRepository: Mocked<IStatsRepository>
    let mockSettingRepository: Mocked<ISettingRepository>
    let mockUserRepository: Mocked<IUserRepository>
    let mockFamilyRepository: Mocked<IFamilyRepository>
    let mockInvoiceService: Mocked<IInvoiceUseCase>
    let sut: StatsService

    beforeEach(() => {
        mockStatsRepository = {
            getTransactionsInPeriod: vi.fn(),
            getTransactionsInPeriodForCouple: vi.fn(),
            getCardTransactionsForInvoices: vi.fn().mockResolvedValue([]),
            sumPendingExpenseByCards: vi.fn(),
            getAccountBalances: vi.fn(),
            // Padrão "sem cartão nenhum" — os testes de getCardInvoices/pending
            // invoice sobrescrevem com mockResolvedValueOnce quando precisam de
            // cartões de verdade; os demais (ex: getTotalBalance) não deveriam
            // ter que se preocupar com esse cálculo interno de getMonthData.
            getCardsByUserId: vi.fn().mockResolvedValue([]),
            getSavingsTotals: vi.fn(),
            getSavingsTotalsForCouple: vi.fn(),
        }

        mockSettingRepository = {
            findByUserId: vi.fn(),
            upsert: vi.fn(),
        }

        mockUserRepository = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn().mockResolvedValue(mockPersonalUser),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockFamilyRepository = {
            createFamily: vi.fn(),
            findFamilyById: vi.fn(),
            countPersonalMembers: vi.fn(),
            findCoupleAccount: vi.fn(),
            createInvite: vi.fn(),
            findPendingInviteByFamilyId: vi.fn(),
            findInviteByToken: vi.fn(),
            updateInvite: vi.fn(),
        }

        mockInvoiceService = {
            getOrCreateInvoice: vi.fn().mockResolvedValue({ id: 'invoice-default', cardId: 'card-1', year: 2026, month: 3, closingDate: new Date(), dueDate: new Date() }),
            getOrCreateInvoicesForCards: vi.fn().mockImplementation(async (cards: any[]) =>
                new Map(cards.map((c) => [c.id, { id: `invoice-${c.id}`, cardId: c.id, year: 2026, month: 3, closingDate: new Date(), dueDate: new Date() }])),
            ),
            resolveInvoiceIdForDate: vi.fn(),
            updateInvoice: vi.fn(),
            moveTransactionInvoice: vi.fn(),
        }

        sut = new StatsService(mockStatsRepository, mockSettingRepository, mockUserRepository, mockFamilyRepository, mockInvoiceService)
    })

    // A busca agora é uma só pra todos os cartões: cada lançamento diz de qual
    // cartão é, e o serviço separa.
    const mockCardTransactions = (cardId: string, rows: any[]) =>
        mockStatsRepository.getCardTransactionsForInvoices.mockResolvedValueOnce(rows.map((t) => ({ cardId, ...t })) as any)

    describe('getMonthData', () => {
        it('should calculate income, expense, and balance correctly ignoring pending/cancelled and transfers', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 100, category: { type: 'INCOME' }, status: 'PAID' },
                { amount: 50, category: { type: 'EXPENSE' }, status: 'PAID' },
                { amount: 200, category: { type: 'INCOME' }, status: 'PENDING' }, // Ignorad
                { amount: 300, category: { type: 'EXPENSE' }, status: 'CANCELLED' }, // Ignorad
                { amount: 1000, category: { type: 'INCOME' }, status: 'PAID', description: 'Transferência entre contas' }, // Transfer Ignited
                {
                    id: 'pending-1',
                    amount: 80,
                    category: { type: 'EXPENSE', name: 'Moradia' },
                    status: 'PENDING',
                    cardId: null,
                    description: 'Aluguel',
                    date: new Date('2026-03-10'),
                },
            ] as any)

            const result = await sut.getMonthData('user-id', 2026, 3)

            expect(mockStatsRepository.getTransactionsInPeriod).toHaveBeenCalledWith('user-id', new Date(2026, 2, 1), new Date(2026, 2, 31, 23, 59, 59, 999))
            expect(result).toEqual({
                month: '2026-03',
                income: 100,
                expense: 50,
                balance: 50,
                transactionCount: 3, // Only the valid 2 PAID non-transfer + 1 Transfer which counts as PAID transaction
                pendingInvoiceTotal: 0,
                pendingInvoiceByCard: [],
                cardlessPendingTotal: 80,
                cardlessPending: [
                    { id: 'pending-1', description: 'Aluguel', amount: 80, date: new Date('2026-03-10').toISOString(), categoryName: 'Moradia' },
                ],
            })
        })

        it('should aggregate personal siblings isCasal transactions when userId is a couple account', async () => {
            mockUserRepository.findById.mockResolvedValueOnce({ ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE', familyId: 'family-1' })
            mockFamilyRepository.findFamilyById.mockResolvedValueOnce({
                id: 'family-1',
                users: [
                    { ...mockPersonalUser, id: 'partner-a' },
                    { ...mockPersonalUser, id: 'partner-b' },
                    { ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE' },
                ],
            } as any)

            mockStatsRepository.getTransactionsInPeriodForCouple.mockResolvedValueOnce([
                { amount: 100, category: { type: 'INCOME' }, status: 'PAID' },
                { amount: 50, category: { type: 'EXPENSE' }, status: 'PAID' },
            ] as any)

            const result = await sut.getMonthData('couple-id', 2026, 3)

            expect(mockStatsRepository.getTransactionsInPeriodForCouple).toHaveBeenCalledWith('couple-id', ['partner-a', 'partner-b'], new Date(2026, 2, 1), new Date(2026, 2, 31, 23, 59, 59, 999))
            expect(mockStatsRepository.getTransactionsInPeriod).not.toHaveBeenCalled()
            expect(result.income).toBe(100)
            expect(result.expense).toBe(50)
        })
    })

    describe('lançamentos sem categoria', () => {
        it('getMonthData conta pelo tipo da própria transação e rotula a pendência como "Sem categoria"', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 100, type: 'INCOME', categoryId: null, category: null, status: 'PAID' },
                { amount: 40, type: 'EXPENSE', categoryId: null, category: null, status: 'PAID' },
                {
                    id: 'p-1',
                    amount: 25,
                    type: 'EXPENSE',
                    categoryId: null,
                    category: null,
                    status: 'PENDING',
                    cardId: null,
                    description: 'Padaria',
                    date: new Date('2026-03-10'),
                },
            ] as any)

            const result = await sut.getMonthData('user-id', 2026, 3)

            expect(result.income).toBe(100)
            expect(result.expense).toBe(40)
            expect(result.cardlessPendingTotal).toBe(25)
            expect(result.cardlessPending[0]).toMatchObject({ id: 'p-1', categoryName: 'Sem categoria' })
        })

        it('getCategoryBreakdown agrupa sem categoria num bucket com categoryId null, um por tipo', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 50, type: 'EXPENSE', categoryId: 'cat-1', category: { name: 'Food', color: 'red', type: 'EXPENSE' }, status: 'PAID' },
                { amount: 10, type: 'EXPENSE', categoryId: null, category: null, status: 'PAID' },
                { amount: 15, type: 'EXPENSE', categoryId: null, category: null, status: 'PAID' },
                { amount: 70, type: 'INCOME', categoryId: null, category: null, status: 'PAID' },
            ] as any)
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)

            const result = await sut.getCategoryBreakdown('user-id', 2026, 3)

            expect(result.categories).toHaveLength(3)
            expect(result.categories.find((c) => c.categoryId === null && c.type === 'EXPENSE')).toMatchObject({
                name: 'Sem categoria',
                total: 25,
                count: 2,
            })
            expect(result.categories.find((c) => c.categoryId === null && c.type === 'INCOME')).toMatchObject({ total: 70, count: 1 })
        })

        it('getCategoryAlerts inclui o bucket sem categoria nas despesas', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 30, type: 'EXPENSE', categoryId: null, category: null, status: 'PAID' },
            ] as any)
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)

            const result = await sut.getCategoryAlerts('user-id', 2026, 3)

            expect(result.totalExpenses).toBe(30)
            expect(result.alerts[0]).toMatchObject({ categoryId: null, percentageOfTotal: 100 })
        })
    })

    describe('getTotalBalance', () => {
        it('should sum checking balance with savings totals', async () => {
            // MonthData Mock
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 200, category: { type: 'INCOME' }, status: 'PAID' }
            ] as any)

            mockStatsRepository.getSavingsTotals.mockResolvedValueOnce(500)

            const result = await sut.getTotalBalance('user-id', 2026, 3)

            expect(result.checkingBalance).toBe(200)
            expect(result.totalSavings).toBe(500)
            expect(result.totalBalance).toBe(700)
        })

        it('should use couple-aggregated savings totals when userId is a couple account', async () => {
            mockUserRepository.findById.mockResolvedValue({ ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE', familyId: 'family-1' })
            mockFamilyRepository.findFamilyById.mockResolvedValue({
                id: 'family-1',
                users: [
                    { ...mockPersonalUser, id: 'partner-a' },
                    { ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE' },
                ],
            } as any)

            mockStatsRepository.getTransactionsInPeriodForCouple.mockResolvedValueOnce([
                { amount: 200, category: { type: 'INCOME' }, status: 'PAID' },
            ] as any)
            mockStatsRepository.getSavingsTotalsForCouple.mockResolvedValueOnce(900)

            const result = await sut.getTotalBalance('couple-id', 2026, 3)

            expect(mockStatsRepository.getSavingsTotalsForCouple).toHaveBeenCalledWith('couple-id', ['partner-a'])
            expect(mockStatsRepository.getSavingsTotals).not.toHaveBeenCalled()
            expect(result.totalSavings).toBe(900)
            expect(result.totalBalance).toBe(1100)
        })

        it('resolve usuário e família uma vez só por requisição', async () => {
            mockUserRepository.findById.mockResolvedValue({ ...mockPersonalUser, id: 'couple-id', accountType: 'COUPLE', familyId: 'family-1' })
            mockFamilyRepository.findFamilyById.mockResolvedValue({
                id: 'family-1',
                users: [{ ...mockPersonalUser, id: 'partner-a' }],
            } as any)
            mockStatsRepository.getTransactionsInPeriodForCouple.mockResolvedValueOnce([])
            mockStatsRepository.getSavingsTotalsForCouple.mockResolvedValueOnce(0)

            await sut.getTotalBalance('couple-id', 2026, 3)

            expect(mockUserRepository.findById).toHaveBeenCalledTimes(1)
            expect(mockFamilyRepository.findFamilyById).toHaveBeenCalledTimes(1)
            // O pendente das faturas usa os mesmos ids já resolvidos.
            expect(mockStatsRepository.getCardsByUserId).toHaveBeenCalledWith('partner-a')
        })
    })

    describe('getCategoryBreakdown', () => {
        it('should group transactions by category and sum amounts', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 50, categoryId: 'cat-1', category: { name: 'Food', color: 'red', type: 'EXPENSE' }, status: 'PAID' },
                { amount: 30, categoryId: 'cat-1', category: { name: 'Food', color: 'red', type: 'EXPENSE' }, status: 'PAID' },
                { amount: 150, categoryId: 'cat-2', category: { name: 'Salary', color: 'green', type: 'INCOME' }, status: 'PAID' },
            ] as any)

            mockSettingRepository.findByUserId.mockResolvedValueOnce({ spendingGoal: 2000 } as any)

            const result = await sut.getCategoryBreakdown('user-id', 2026, 3)

            expect(result.spendingGoal).toBe(2000)
            expect(result.categories).toHaveLength(2)
            expect(result.categories.find(c => c.categoryId === 'cat-1')).toMatchObject({ total: 80, count: 2, name: 'Food' })
            expect(result.categories.find(c => c.categoryId === 'cat-1')).toMatchObject({ total: 80, count: 2, name: 'Food' })
            expect(result.categories.find(c => c.categoryId === 'cat-2')).toMatchObject({ total: 150, count: 1, name: 'Salary' })
        })

        it('should handle missing settings when getting breakdown', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([])
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)

            const result = await sut.getCategoryBreakdown('user-id', 2026, 3)

            expect(result.spendingGoal).toBe(0)
            expect(result.categories).toHaveLength(0)
        })
    })

    describe('getCategoryAlerts', () => {
        it('should list alerts for overspending ignoring income', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 500, categoryId: 'cat-1', category: { name: 'Retail', color: 'red', type: 'EXPENSE' }, status: 'PAID' },
                { amount: 100, categoryId: 'cat-2', category: { name: 'Food', color: 'orange', type: 'EXPENSE' }, status: 'PAID' },
                { amount: 2000, categoryId: 'cat-3', category: { name: 'Salary', color: 'green', type: 'INCOME' }, status: 'PAID' },
            ] as any)

            mockSettingRepository.findByUserId.mockResolvedValueOnce({ spendingGoal: 300 } as any)

            const result = await sut.getCategoryAlerts('user-id', 2026, 3)

            expect(result.spendingGoal).toBe(300)
            expect(result.totalExpenses).toBe(600)
            expect(result.overBudget).toBe(true)
            expect(result.alerts).toHaveLength(2) // Only EXPENSE categories
            expect(result.alerts[0].name).toBe('Retail') // Sorted by max expense (500)
            expect(result.alerts[0].name).toBe('Retail') // Sorted by max expense (500)
            expect(result.alerts[0].percentageOfTotal).toBeCloseTo((500 / 600) * 100)
        })

        it('should list alerts without errors when there are no expenses', async () => {
            mockStatsRepository.getTransactionsInPeriod.mockResolvedValueOnce([
                { amount: 0, categoryId: 'cat-0', category: { name: 'Free', color: 'gray', type: 'EXPENSE' }, status: 'PAID' }
            ] as any)
            mockSettingRepository.findByUserId.mockResolvedValueOnce({ spendingGoal: 300 } as any)

            const result = await sut.getCategoryAlerts('user-id', 2026, 3)

            expect(result.spendingGoal).toBe(300)
            expect(result.totalExpenses).toBe(0)
            expect(result.alerts).toHaveLength(1)
            expect(result.alerts[0].percentageOfTotal).toBe(0)
        })
    })

    describe('getCardInvoices', () => {
        it('should list transactions matching the target month, using each installment\'s own stored date and amount as-is', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-1', hasCredit: true, hasDebit: false, limit: 1000 } as any
            ])

            mockCardTransactions('card-1', [
                // Own date falls in a different month — should be ignored
                { amount: 100, category: { type: 'EXPENSE' }, date: new Date(2026, 1, 1, 12, 0, 0), installments: 1, status: 'PAID' },
                // Matching single transaction
                { amount: 200, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 1, 12, 0, 0), installments: 1, status: 'PENDING' },
                // Installment #2 of 10 — addTransaction already stores it as its own row,
                // already divided (1000/10=100) and already dated to its real due month.
                { amount: 100, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 5, 12, 0, 0), installments: 10, currentInstallment: 2, status: 'PAID' },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(result).toHaveLength(1)
            expect(result[0].card.id).toBe('card-1')
            expect(result[0].transactions).toHaveLength(2)

            const installmentTx = result[0].transactions.find((t: any) => t.installments === 10)
            expect(installmentTx).toBeDefined()
            expect(installmentTx.currentInstallment).toBe(2)
            expect(installmentTx.amount).toBe(100) // stored as-is, not divided again

            // Pending sum
            expect(result[0].totalPending).toBe(200)

            // Total sum
            expect(result[0].total).toBe(300) // 200 pending + 100 installment
        })

        it('should handle card without limit and exclude transactions outside the target month', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-no-limit', hasCredit: true, hasDebit: false, limit: null } as any
            ])

            mockCardTransactions('card-no-limit', [
                // Own due date is in a past month
                { amount: 200, category: { type: 'EXPENSE' }, date: new Date(2025, 1, 1, 12, 0, 0), installments: 5, currentInstallment: 1, status: 'PAID' },
                // Own due date is in a future month
                { amount: 200, category: { type: 'EXPENSE' }, date: new Date(2026, 6, 1, 12, 0, 0), installments: 5, currentInstallment: 1, status: 'PAID' },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(result).toHaveLength(1)
            expect(result[0].card.id).toBe('card-no-limit')
            expect(result[0].card.limit).toBeNull()
            expect(result[0].transactions).toHaveLength(0) // None match
        })

        it('should only count CREDIT-side transactions for a combined credit+debit card', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-combo', hasCredit: true, hasDebit: true, limit: 1000 } as any
            ])

            mockCardTransactions('card-combo', [
                { amount: 200, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 1, 12, 0, 0), installments: 1, status: 'PAID', paymentMethod: 'CREDIT' },
                { amount: 300, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 2, 12, 0, 0), installments: 1, status: 'PAID', paymentMethod: 'DEBIT' },
                // Lançamento antigo, de antes do paymentMethod existir — não conta numa fatura combinada.
                { amount: 400, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 3, 12, 0, 0), installments: 1, status: 'PAID', paymentMethod: null },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(result).toHaveLength(1)
            expect(result[0].transactions).toHaveLength(1)
            expect(result[0].total).toBe(200)
        })

        it('should roll a purchase made on/after the closing date into the next invoice month', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-1', hasCredit: true, hasDebit: false, limit: 1000, closingDate: 15 } as any
            ])

            mockCardTransactions('card-1', [
                // Fecha dia 15 — comprado dia 20 de fevereiro (depois do fechamento) já é fatura de março
                { amount: 100, category: { type: 'EXPENSE' }, date: new Date(2026, 1, 20, 12, 0, 0), status: 'PENDING' },
                // Comprado dia 10 de março, antes do fechamento de março — também é fatura de março
                { amount: 200, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 10, 12, 0, 0), status: 'PENDING' },
                // Comprado dia 10 de fevereiro, antes do fechamento — é fatura de fevereiro, não entra aqui
                { amount: 999, category: { type: 'EXPENSE' }, date: new Date(2026, 1, 10, 12, 0, 0), status: 'PENDING' },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(result[0].transactions).toHaveLength(2)
            expect(result[0].total).toBe(300)
        })

        it('busca faturas e lançamentos de todos os cartões numa vez só e separa por cartão', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-a', userId: 'user-id', hasCredit: true, hasDebit: false } as any,
                { id: 'card-b', userId: 'user-id', hasCredit: true, hasDebit: false } as any,
                { id: 'conta', userId: 'user-id', hasCredit: false, hasDebit: true } as any,
            ])
            mockStatsRepository.getCardTransactionsForInvoices.mockResolvedValueOnce([
                { cardId: 'card-a', amount: 10, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 3, 12), status: 'PENDING', invoiceId: null },
                { cardId: 'card-b', amount: 20, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 4, 12), status: 'PENDING', invoiceId: 'invoice-card-b' },
                // Já ligada a outra fatura (ex: movida pra seguinte): fica de fora.
                { cardId: 'card-b', amount: 99, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 5, 12), status: 'PENDING', invoiceId: 'outra-fatura' },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(mockInvoiceService.getOrCreateInvoicesForCards).toHaveBeenCalledTimes(1)
            expect(mockInvoiceService.getOrCreateInvoice).not.toHaveBeenCalled()
            expect(mockStatsRepository.getCardTransactionsForInvoices).toHaveBeenCalledTimes(1)
            const [scopes, invoiceIds, windowStart, windowEnd] = mockStatsRepository.getCardTransactionsForInvoices.mock.calls[0]
            expect(scopes).toEqual([{ userId: 'user-id', cardIds: ['card-a', 'card-b'] }])
            expect(invoiceIds).toEqual(['invoice-card-a', 'invoice-card-b'])
            // Fatura de março: compras de fevereiro (depois do fechamento) e de
            // março, com 1 dia de folga de cada lado.
            expect(windowStart).toEqual(new Date(2026, 0, 31))
            expect(windowEnd).toEqual(new Date(2026, 3, 2))

            expect(result.map((r) => [r.card.id, r.total])).toEqual([['card-a', 10], ['card-b', 20]])
        })

        it('sem cartão de crédito não busca fatura nem lançamento', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([{ id: 'conta', userId: 'user-id', hasCredit: false, hasDebit: true } as any])

            expect(await sut.getCardInvoices('user-id', 2026, 3)).toEqual([])
            expect(mockInvoiceService.getOrCreateInvoicesForCards).not.toHaveBeenCalled()
            expect(mockStatsRepository.getCardTransactionsForInvoices).not.toHaveBeenCalled()
        })
    })
})
