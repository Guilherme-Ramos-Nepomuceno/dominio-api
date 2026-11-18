import { describe, it, expect, vi } from 'vitest'
import { StatsService } from '../stats.service'
import { TransactionService } from '../transaction.service'
import { CategoryService } from '../category.service'

// Agregados mensais seguem o "mês" financeiro da conta (Setting.monthStartDay);
// com início no dia 1 nada muda.

const personal = { id: 'user-id', accountType: 'PERSONAL', familyId: null }

function makeStats(monthStartDay: number | null) {
    const statsRepository: any = {
        getTransactionsInPeriod: vi.fn().mockResolvedValue([]),
        getTransactionsInPeriodForCouple: vi.fn().mockResolvedValue([]),
        getCardTransactionsForInvoices: vi.fn().mockResolvedValue([]),
        sumPendingExpenseByCards: vi.fn(),
        getAccountBalances: vi.fn(),
        getCardsByUserId: vi.fn().mockResolvedValue([]),
        getSavingsTotals: vi.fn().mockResolvedValue(0),
    }
    const settingRepository: any = {
        findByUserId: vi.fn().mockResolvedValue(monthStartDay === null ? null : { monthStartDay, spendingGoal: 1000 }),
    }
    const userRepository: any = { findById: vi.fn().mockResolvedValue(personal) }
    const sut = new StatsService(statsRepository, settingRepository, userRepository, {} as any, {} as any)
    return { sut, statsRepository }
}

describe('StatsService com monthStartDay', () => {
    it('sem configuração (ou início 1): mês calendário, igual ao comportamento antigo', async () => {
        for (const day of [null, 1]) {
            const { sut, statsRepository } = makeStats(day)
            await sut.getMonthData('user-id', 2026, 2)
            expect(statsRepository.getTransactionsInPeriod).toHaveBeenCalledWith('user-id', new Date(2026, 1, 1), new Date(2026, 2, 0, 23, 59, 59, 999))
        }
    })

    it('início no dia 5: month-data, breakdown, alerts e total-balance usam 05/11 a 04/12', async () => {
        const { sut, statsRepository } = makeStats(5)
        const start = new Date(2026, 10, 5)
        const end = new Date(2026, 11, 4, 23, 59, 59, 999)

        await sut.getMonthData('user-id', 2026, 11)
        await sut.getCategoryBreakdown('user-id', 2026, 11)
        await sut.getCategoryAlerts('user-id', 2026, 11)
        await sut.getTotalBalance('user-id', 2026, 11)

        expect(statsRepository.getTransactionsInPeriod).toHaveBeenCalledTimes(4)
        for (const call of statsRepository.getTransactionsInPeriod.mock.calls) {
            expect(call).toEqual(['user-id', start, end])
        }
    })

    it('breakdown continua devolvendo o spendingGoal mesmo lendo o setting uma vez só', async () => {
        const { sut } = makeStats(5)
        expect((await sut.getCategoryBreakdown('user-id', 2026, 11)).spendingGoal).toBe(1000)
    })
})

describe('TransactionService.findAll com month', () => {
    function make(monthStartDay: number) {
        const transactionRepository: any = { findAll: vi.fn().mockResolvedValue([]), findAllForCouple: vi.fn().mockResolvedValue([]) }
        const userRepository: any = { findById: vi.fn().mockResolvedValue(personal) }
        const settingRepository: any = { findByUserId: vi.fn().mockResolvedValue({ monthStartDay }) }
        const sut = new TransactionService(transactionRepository, userRepository, {} as any, {} as any, {} as any, {} as any, settingRepository)
        return { sut, transactionRepository }
    }

    it('início no dia 1: repassa o filtro como sempre', async () => {
        const { sut, transactionRepository } = make(1)
        await sut.findAll('user-id', { month: '2026-11' })
        expect(transactionRepository.findAll).toHaveBeenCalledWith({ userId: 'user-id', month: '2026-11' })
    })

    it('início no dia 5: vira o recorte explícito do período', async () => {
        const { sut, transactionRepository } = make(5)
        await sut.findAll('user-id', { month: '2026-12' })
        expect(transactionRepository.findAll).toHaveBeenCalledWith({
            userId: 'user-id',
            month: '2026-12',
            dateFrom: new Date(2026, 11, 5),
            dateTo: new Date(2027, 0, 4, 23, 59, 59, 999),
        })
    })
})

describe('CategoryService com grupos', () => {
    function make() {
        const categoryRepository: any = { create: vi.fn().mockResolvedValue({}), findById: vi.fn(), update: vi.fn().mockResolvedValue({}) }
        const groupService: any = {
            assertOwnGroup: vi.fn(),
            defaultGroupIdForNewExpenseCategory: vi.fn().mockResolvedValue('g-life'),
        }
        const sut = new CategoryService(categoryRepository, {} as any, {} as any, groupService)
        return { sut, categoryRepository, groupService }
    }

    it('despesa nova sem grupo vai pra Estilo de vida', async () => {
        const { sut, categoryRepository } = make()
        await sut.create('user-id', { name: 'Pet', color: '#000', type: 'EXPENSE' })
        expect(categoryRepository.create).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g-life', userId: 'user-id' }))
    })

    it('receita e transferência ficam sem grupo', async () => {
        const { sut, categoryRepository, groupService } = make()
        await sut.create('user-id', { name: 'Salário', color: '#000', type: 'INCOME' })
        await sut.create('user-id', { name: 'Transferência', color: '#000', type: 'EXPENSE', excludedFromTotals: true })
        expect(groupService.defaultGroupIdForNewExpenseCategory).not.toHaveBeenCalled()
        expect(categoryRepository.create.mock.calls.map((c: any) => c[0].groupId)).toEqual([null, null])
    })

    it('grupo informado precisa ser da conta e só em despesa', async () => {
        const { sut, groupService } = make()
        await sut.create('user-id', { name: 'Pet', color: '#000', type: 'EXPENSE', groupId: 'g-ess' })
        expect(groupService.assertOwnGroup).toHaveBeenCalledWith('user-id', 'g-ess')
        await expect(sut.create('user-id', { name: 'Bônus', color: '#000', type: 'INCOME', groupId: 'g-ess' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('PATCH com groupId valida o grupo pelo tipo atual da categoria', async () => {
        const { sut, categoryRepository, groupService } = make()
        categoryRepository.findById.mockResolvedValueOnce({ id: 'c1', userId: 'user-id', type: 'EXPENSE' })
        await sut.update('user-id', 'c1', { groupId: 'g-fut' })
        expect(groupService.assertOwnGroup).toHaveBeenCalledWith('user-id', 'g-fut')
        expect(categoryRepository.update).toHaveBeenCalledWith('c1', { groupId: 'g-fut' })
    })
})
