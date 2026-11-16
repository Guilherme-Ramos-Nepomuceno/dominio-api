import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluggyInvestmentService, toInvestmentData } from '../pluggy-investment.service'

// Formato real devolvido pelo MeuPluggy (LCI do Inter, conferida em 2026-11-14).
const lciRaw = {
    id: 'inv-lci',
    name: 'LCI - BANCO INTER S.A',
    type: 'FIXED_INCOME',
    subtype: 'LCI',
    balance: 107.56,
    amount: 107.5691,
    amountOriginal: 102.10000000000001,
    status: 'ACTIVE',
    rate: 90,
    rateType: 'CDI',
    fixedAnnualRate: 0,
    issuer: null,
    date: '2026-11-13T18:57:58.000Z',
    dueDate: '2031-05-27T03:00:00.000Z',
}

describe('toInvestmentData', () => {
    it('guarda o saldo bruto atual, o valor aplicado e a taxa', () => {
        expect(toInvestmentData(lciRaw)).toEqual({
            pluggyInvestmentId: 'inv-lci',
            name: 'LCI - BANCO INTER S.A',
            type: 'FIXED_INCOME',
            subtype: 'LCI',
            issuer: null,
            balance: 107.56,
            amountOriginal: 102.1,
            status: 'ACTIVE',
            rate: 90,
            rateType: 'CDI',
            fixedAnnualRate: 0,
            dueDate: new Date('2031-05-27T03:00:00.000Z'),
            bankUpdatedAt: new Date('2026-11-13T18:57:58.000Z'),
        })
    })

    it('campos ausentes viram null, sem quebrar', () => {
        const data = toInvestmentData({ id: 'x', type: 'MUTUAL_FUND', balance: '50.5' })
        expect(data).toMatchObject({ name: 'Investimento', balance: 50.5, amountOriginal: null, rate: null, dueDate: null, status: null })
    })
})

describe('PluggyInvestmentService', () => {
    let pluggyRepository: any
    let savingsRepository: any
    let client: any
    let sut: PluggyInvestmentService

    const row = (overrides: Record<string, any> = {}) => ({
        id: 'pi-1',
        itemId: 'item-1',
        pluggyInvestmentId: 'inv-lci',
        name: 'LCI - BANCO INTER S.A',
        type: 'FIXED_INCOME',
        subtype: 'LCI',
        issuer: null,
        balance: 107.56,
        amountOriginal: 102.1,
        status: 'ACTIVE',
        rate: 90,
        rateType: 'CDI',
        fixedAnnualRate: 0,
        dueDate: new Date('2031-05-27T03:00:00.000Z'),
        bankUpdatedAt: null,
        savingsGoalId: null,
        ...overrides,
    })

    beforeEach(() => {
        pluggyRepository = {
            upsertInvestment: vi.fn().mockResolvedValue(row()),
            findLinkedSavingsGoalIds: vi.fn().mockResolvedValue([]),
            sumInvestmentBalanceByGoal: vi.fn().mockResolvedValue(new Map()),
            findInvestmentsByUserId: vi.fn().mockResolvedValue([row()]),
            findInvestmentForUser: vi.fn().mockResolvedValue(row()),
            setInvestmentSavingsGoal: vi.fn().mockImplementation(async (_id: string, goalId: string | null) => row({ savingsGoalId: goalId })),
        }
        savingsRepository = {
            findById: vi.fn().mockResolvedValue({ id: 'goal-1', userId: 'user-1', currentAmount: 50 }),
            update: vi.fn().mockResolvedValue({}),
        }
        client = { fetchInvestments: vi.fn().mockResolvedValue({ results: [lciRaw], total: 1, totalPages: 1, page: 1 }) }
        sut = new PluggyInvestmentService(pluggyRepository, savingsRepository)
    })

    it('sync guarda cada investimento de cada item, página por página', async () => {
        client.fetchInvestments
            .mockResolvedValueOnce({ results: [lciRaw], totalPages: 2 })
            .mockResolvedValueOnce({ results: [{ ...lciRaw, id: 'inv-2' }], totalPages: 2 })
            .mockResolvedValueOnce({ results: [], totalPages: 1 })
        const count = await sut.syncInvestments('user-1', client, [
            { id: 'item-1', pluggyItemId: 'p-1' },
            { id: 'item-2', pluggyItemId: 'p-2' },
        ])
        expect(count).toBe(2)
        expect(client.fetchInvestments).toHaveBeenCalledWith('p-1', undefined, { page: 1, pageSize: 100 })
        expect(client.fetchInvestments).toHaveBeenCalledWith('p-1', undefined, { page: 2, pageSize: 100 })
        expect(pluggyRepository.upsertInvestment).toHaveBeenCalledWith('item-1', expect.objectContaining({ pluggyInvestmentId: 'inv-lci' }))
        expect(pluggyRepository.upsertInvestment).toHaveBeenCalledWith('item-1', expect.objectContaining({ pluggyInvestmentId: 'inv-2' }))
    })

    it('um item falhando não impede os outros', async () => {
        client.fetchInvestments.mockRejectedValueOnce(new Error('PRODUCT_NOT_ENABLED')).mockResolvedValueOnce({ results: [lciRaw], totalPages: 1 })
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        const count = await sut.syncInvestments('user-1', client, [
            { id: 'item-1', pluggyItemId: 'p-1' },
            { id: 'item-2', pluggyItemId: 'p-2' },
        ])
        expect(count).toBe(1)
        spy.mockRestore()
    })

    it('depois do sync, reserva ligada passa a ter o saldo do banco', async () => {
        pluggyRepository.findLinkedSavingsGoalIds.mockResolvedValue(['goal-1'])
        pluggyRepository.sumInvestmentBalanceByGoal.mockResolvedValue(new Map([['goal-1', 107.56]]))
        await sut.syncInvestments('user-1', client, [{ id: 'item-1', pluggyItemId: 'p-1' }])
        expect(savingsRepository.update).toHaveBeenCalledWith('goal-1', { currentAmount: 107.56 })
    })

    it('saldo já igual não regrava a reserva', async () => {
        pluggyRepository.findLinkedSavingsGoalIds.mockResolvedValue(['goal-1'])
        pluggyRepository.sumInvestmentBalanceByGoal.mockResolvedValue(new Map([['goal-1', 50]]))
        await sut.refreshLinkedGoals('user-1')
        expect(savingsRepository.update).not.toHaveBeenCalled()
    })

    it('lista com o rendimento calculado (saldo - aplicado) só pro que está ativo', async () => {
        pluggyRepository.findInvestmentsByUserId.mockResolvedValue([row(), row({ id: 'pi-2', status: 'TOTAL_WITHDRAWAL', balance: 0 })])
        const list = await sut.list('user-1')
        expect(list[0]).toMatchObject({ id: 'pi-1', balance: 107.56, amountOriginal: 102.1, profit: 5.46, dueDate: '2031-05-27T03:00:00.000Z' })
        expect(list[1].profit).toBeNull()
    })

    it('ligar a uma reserva da pessoa grava o vínculo e recalcula o saldo', async () => {
        pluggyRepository.findLinkedSavingsGoalIds.mockResolvedValue(['goal-1'])
        pluggyRepository.sumInvestmentBalanceByGoal.mockResolvedValue(new Map([['goal-1', 107.56]]))
        const result = await sut.linkToSavingsGoal('user-1', 'pi-1', 'goal-1')
        expect(result.savingsGoalId).toBe('goal-1')
        expect(pluggyRepository.setInvestmentSavingsGoal).toHaveBeenCalledWith('pi-1', 'goal-1')
        expect(savingsRepository.update).toHaveBeenCalledWith('goal-1', { currentAmount: 107.56 })
    })

    it('não liga em reserva de outra pessoa', async () => {
        savingsRepository.findById.mockResolvedValue({ id: 'goal-x', userId: 'outra', currentAmount: 0 })
        await expect(sut.linkToSavingsGoal('user-1', 'pi-1', 'goal-x')).rejects.toMatchObject({ statusCode: 404 })
        expect(pluggyRepository.setInvestmentSavingsGoal).not.toHaveBeenCalled()
    })

    it('investimento que não é da pessoa → 404', async () => {
        pluggyRepository.findInvestmentForUser.mockResolvedValue(null)
        await expect(sut.linkToSavingsGoal('user-1', 'pi-x', null)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('desligar (null) mantém a reserva com o último saldo conhecido', async () => {
        await sut.linkToSavingsGoal('user-1', 'pi-1', null)
        expect(pluggyRepository.setInvestmentSavingsGoal).toHaveBeenCalledWith('pi-1', null)
        expect(savingsRepository.update).not.toHaveBeenCalled()
    })
})
