import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { StatsService } from '../stats.service'
import { IStatsRepository } from '../../types/protocols/stats-repository.protocol'
import { ISettingRepository } from '../../types/protocols/setting-repository.protocol'

describe('StatsService', () => {
    let mockStatsRepository: Mocked<IStatsRepository>
    let mockSettingRepository: Mocked<ISettingRepository>
    let sut: StatsService

    beforeEach(() => {
        mockStatsRepository = {
            getMonthlyTransactions: vi.fn(),
            getAllTransactionsByCard: vi.fn(),
            getCardsByUserId: vi.fn(),
            getSavingsTotals: vi.fn(),
            getAccountBalance: vi.fn(),
        }

        mockSettingRepository = {
            findByUserId: vi.fn(),
            upsert: vi.fn(),
        }

        sut = new StatsService(mockStatsRepository, mockSettingRepository)
    })

    describe('getMonthData', () => {
        it('should calculate income, expense, and balance correctly ignoring pending/cancelled and transfers', async () => {
            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([
                { amount: 100, category: { type: 'INCOME' }, status: 'PAID' },
                { amount: 50, category: { type: 'EXPENSE' }, status: 'PAID' },
                { amount: 200, category: { type: 'INCOME' }, status: 'PENDING' }, // Ignorad
                { amount: 300, category: { type: 'EXPENSE' }, status: 'CANCELLED' }, // Ignorad
                { amount: 1000, category: { type: 'INCOME' }, status: 'PAID', description: 'Transferência entre contas' }, // Transfer Ignited
            ] as any)

            const result = await sut.getMonthData('user-id', 2026, 3)

            expect(mockStatsRepository.getMonthlyTransactions).toHaveBeenCalledWith('user-id', 2026, 3)
            expect(result).toEqual({
                month: '2026-03',
                income: 100,
                expense: 50,
                balance: 50,
                transactionCount: 3 // Only the valid 2 PAID non-transfer + 1 Transfer which counts as PAID transaction
            })
        })
    })

    describe('getTotalBalance', () => {
        it('should sum checking balance with savings totals', async () => {
            // MonthData Mock
            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([
                { amount: 200, category: { type: 'INCOME' }, status: 'PAID' }
            ] as any)

            mockStatsRepository.getSavingsTotals.mockResolvedValueOnce(500)

            const result = await sut.getTotalBalance('user-id', 2026, 3)

            expect(result.checkingBalance).toBe(200)
            expect(result.totalSavings).toBe(500)
            expect(result.totalBalance).toBe(700)
        })
    })

    describe('getCategoryBreakdown', () => {
        it('should group transactions by category and sum amounts', async () => {
            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([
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
            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([])
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)

            const result = await sut.getCategoryBreakdown('user-id', 2026, 3)

            expect(result.spendingGoal).toBe(0)
            expect(result.categories).toHaveLength(0)
        })
    })

    describe('getCategoryAlerts', () => {
        it('should list alerts for overspending ignoring income', async () => {
            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([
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
            mockStatsRepository.getMonthlyTransactions.mockResolvedValueOnce([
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
        it('should list specific month invoices for credit cards handling installments correctly', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-1', type: 'CREDIT', limit: 1000 } as any
            ])

            mockStatsRepository.getAllTransactionsByCard.mockResolvedValueOnce([
                // Expired single transaction (should be ignored)
                { amount: 100, category: { type: 'EXPENSE' }, date: new Date(2026, 1, 1, 12, 0, 0), installments: 1, status: 'PAID' },
                // Matching single transaction
                { amount: 200, category: { type: 'EXPENSE' }, date: new Date(2026, 2, 1, 12, 0, 0), installments: 1, status: 'PENDING' },
                // Matching installment transaction (Month 2 of 10) starting in Feb 2026 -> Mar 2026 is month 2.
                { amount: 1000, category: { type: 'EXPENSE' }, date: new Date(2026, 1, 5, 12, 0, 0), installments: 10, status: 'PAID' },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(result).toHaveLength(1)
            expect(result[0].card.id).toBe('card-1')
            // Single matches 1, Installment matches 1
            expect(result[0].transactions).toHaveLength(2)

            const currentInstallmentTx = result[0].transactions.find((t: any) => t.installments === 10)
            expect(currentInstallmentTx).toBeDefined()
            expect(currentInstallmentTx.currentInstallment).toBe(2)
            expect(currentInstallmentTx.amount).toBe(100) // 1000 / 10

            // Pending sum
            expect(result[0].totalPending).toBe(200)

            // Total sum
            expect(result[0].total).toBe(300) // 200 pending + 100 installment
            // Total sum
            expect(result[0].total).toBe(300) // 200 pending + 100 installment
        })

        it('should handle card without limit and exclude out of bounds installments', async () => {
            mockStatsRepository.getCardsByUserId.mockResolvedValueOnce([
                { id: 'card-no-limit', type: 'CREDIT', limit: null } as any
            ])

            mockStatsRepository.getAllTransactionsByCard.mockResolvedValueOnce([
                // Installment transaction ending before the target month
                { amount: 1000, category: { type: 'EXPENSE' }, date: new Date(2025, 1, 1, 12, 0, 0), installments: 5, status: 'PAID' },
                // Installment transaction starting after the target month
                { amount: 1000, category: { type: 'EXPENSE' }, date: new Date(2026, 6, 1, 12, 0, 0), installments: 5, status: 'PAID' },
            ] as any)

            const result = await sut.getCardInvoices('user-id', 2026, 3)

            expect(result).toHaveLength(1)
            expect(result[0].card.id).toBe('card-no-limit')
            expect(result[0].card.limit).toBeNull()
            expect(result[0].transactions).toHaveLength(0) // None match
        })
    })
})
