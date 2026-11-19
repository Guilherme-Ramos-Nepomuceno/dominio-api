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
    let composition: any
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
        allocations: [],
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
        composition = {
            reconcile: vi.fn().mockResolvedValue(undefined),
            setInvestmentAllocations: vi.fn().mockResolvedValue(undefined),
        }
        client = { fetchInvestments: vi.fn().mockResolvedValue({ results: [lciRaw], total: 1, totalPages: 1, page: 1 }) }
        sut = new PluggyInvestmentService(pluggyRepository, composition)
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

    it('depois do sync, as reservas são ajustadas ao que o banco mostra', async () => {
        await sut.syncInvestments('user-1', client, [{ id: 'item-1', pluggyItemId: 'p-1' }])
        expect(composition.reconcile).toHaveBeenCalledWith('user-1')
    })

    it('lista só o que tem saldo positivo, com o rendimento (saldo - aplicado) e as partes das reservas', async () => {
        pluggyRepository.findInvestmentsByUserId.mockResolvedValue([
            row({ allocations: [{ savingsGoalId: 'g1', amount: 100, savingsGoal: { name: 'Emergência' } }, { savingsGoalId: 'g2', amount: 7.56, savingsGoal: { name: 'Guardado' } }] }),
            row({ id: 'pi-2', status: 'TOTAL_WITHDRAWAL', balance: 0 }),
            row({ id: 'pi-3', status: 'ACTIVE', balance: 0 }),
        ])
        const list = await sut.list('user-1')
        expect(composition.reconcile).toHaveBeenCalledWith('user-1')
        expect(list).toHaveLength(1)
        expect(list[0]).toMatchObject({ id: 'pi-1', balance: 107.56, amountOriginal: 102.1, profit: 5.46, dueDate: '2031-05-27T03:00:00.000Z' })
        expect(list[0].allocations).toEqual([
            { savingsGoalId: 'g1', name: 'Emergência', amount: 100 },
            { savingsGoalId: 'g2', name: 'Guardado', amount: 7.56 },
        ])
    })

    it('ligar a uma reserva (modo antigo) manda o investimento inteiro para ela', async () => {
        await sut.linkToSavingsGoal('user-1', 'pi-1', 'goal-1')
        expect(composition.setInvestmentAllocations).toHaveBeenCalledWith('user-1', 'pi-1', [{ savingsGoalId: 'goal-1', amount: 107.56 }])
    })

    it('desligar (null) manda tudo para Guardado', async () => {
        await sut.linkToSavingsGoal('user-1', 'pi-1', null)
        expect(composition.setInvestmentAllocations).toHaveBeenCalledWith('user-1', 'pi-1', [])
    })

    it('investimento que não é da pessoa → 404', async () => {
        pluggyRepository.findInvestmentForUser.mockResolvedValue(null)
        await expect(sut.linkToSavingsGoal('user-1', 'pi-x', null)).rejects.toMatchObject({ statusCode: 404 })
        expect(composition.setInvestmentAllocations).not.toHaveBeenCalled()
    })
})
