import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { Prisma } from '@prisma/client'
import { GoalService } from '../goal.service'
import { IGoalRepository } from '../../types/protocols/goal-repository.protocol'
import { ISavingsRepository } from '../../types/protocols/savings-repository.protocol'
import { AppError } from '../../errors/AppError'

const mockDate = new Date()
const D = (n: number) => new Prisma.Decimal(n)

// Objetivo como o repositório devolve: com as alocações de reserva.
const goalRow = (allocations: any[] = []) => ({
    id: 'goal-1',
    name: 'Viagem',
    targetAmount: D(5000),
    currentAmount: D(0),
    icon: null,
    deadline: mockDate,
    userId: 'user-id',
    createdAt: mockDate,
    updatedAt: mockDate,
    allocations,
})

const allocationRow = (savingsGoalId: string, name: string, amount: number) => ({
    savingsGoalId,
    amount: D(amount),
    savingsGoal: { id: savingsGoalId, name },
})

const reserve = (overrides: any = {}) => ({
    id: 'savings-1',
    userId: 'user-id',
    name: 'Emergência',
    currentAmount: D(1000),
    ...overrides,
})

describe('GoalService', () => {
    let mockGoalRepository: Mocked<IGoalRepository>
    let mockSavingsRepository: Mocked<ISavingsRepository>
    let sut: GoalService

    beforeEach(() => {
        mockGoalRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            sumAllocatedFromSavings: vi.fn(),
            upsertAllocation: vi.fn(),
            deleteAllocation: vi.fn(),
        } as any
        mockSavingsRepository = { findById: vi.fn() } as any

        sut = new GoalService(mockGoalRepository, mockSavingsRepository)
    })

    describe('progresso do objetivo', () => {
        it('soma as reservas alocadas como currentAmount', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(goalRow([
                allocationRow('savings-1', 'Emergência', 300.1),
                allocationRow('savings-2', 'Viagem extra', 199.9),
            ]) as any)

            const result = await sut.findById('user-id', 'goal-1')

            expect(result.currentAmount).toBe(500)
            expect(result.targetAmount).toBe(5000)
            expect(result.allocations).toEqual([
                { savingsGoalId: 'savings-1', name: 'Emergência', amount: 300.1 },
                { savingsGoalId: 'savings-2', name: 'Viagem extra', amount: 199.9 },
            ])
        })

        it('objetivo sem alocação começa em zero', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(goalRow() as any)

            const result = await sut.findById('user-id', 'goal-1')

            expect(result.currentAmount).toBe(0)
            expect(result.allocations).toEqual([])
        })

        it('não deixa de outro usuário e responde 404', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce({ ...goalRow(), userId: 'other' } as any)

            await expect(sut.findById('user-id', 'goal-1')).rejects.toMatchObject({ statusCode: 404 })
        })
    })

    describe('create / update', () => {
        it('create devolve o objetivo sem alocação e ignora currentAmount', async () => {
            mockGoalRepository.create.mockResolvedValueOnce(goalRow() as any)

            const result = await sut.create('user-id', { name: 'Viagem', targetAmount: 5000 })

            expect(mockGoalRepository.create).toHaveBeenCalledWith({ name: 'Viagem', targetAmount: 5000, userId: 'user-id' })
            expect(result.currentAmount).toBe(0)
        })

        it('update só atualiza os campos do objetivo e devolve a visão nova', async () => {
            mockGoalRepository.findById.mockResolvedValue(goalRow([allocationRow('savings-1', 'Emergência', 50)]) as any)
            mockGoalRepository.update.mockResolvedValueOnce(goalRow() as any)

            const result = await sut.update('user-id', 'goal-1', { name: 'Viagem 2027' })

            expect(mockGoalRepository.update).toHaveBeenCalledWith('goal-1', { name: 'Viagem 2027' })
            expect(result.currentAmount).toBe(50)
        })

        it('delete responde 404 quando o objetivo não é do usuário', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.delete('user-id', 'goal-1')).rejects.toBeInstanceOf(AppError)
            expect(mockGoalRepository.delete).not.toHaveBeenCalled()
        })
    })

    describe('allocate', () => {
        beforeEach(() => {
            mockGoalRepository.findById.mockResolvedValue(goalRow([allocationRow('savings-1', 'Emergência', 100)]) as any)
            mockSavingsRepository.findById.mockResolvedValue(reserve() as any)
            mockGoalRepository.sumAllocatedFromSavings.mockResolvedValue(0)
        })

        it('grava a alocação quando cabe no saldo livre da reserva', async () => {
            const result = await sut.allocate('user-id', 'goal-1', 'savings-1', 250)

            expect(mockGoalRepository.upsertAllocation).toHaveBeenCalledWith('goal-1', 'savings-1', 250)
            expect(mockGoalRepository.sumAllocatedFromSavings).toHaveBeenCalledWith('savings-1', 'goal-1')
            expect(result.currentAmount).toBe(100)
        })

        it('desconta o que outros objetivos já tiram da reserva', async () => {
            mockGoalRepository.sumAllocatedFromSavings.mockResolvedValueOnce(800)

            await expect(sut.allocate('user-id', 'goal-1', 'savings-1', 201)).rejects.toMatchObject({ statusCode: 400 })
            expect(mockGoalRepository.upsertAllocation).not.toHaveBeenCalled()
        })

        it('aceita exatamente o saldo livre', async () => {
            mockGoalRepository.sumAllocatedFromSavings.mockResolvedValueOnce(800)

            await sut.allocate('user-id', 'goal-1', 'savings-1', 200)

            expect(mockGoalRepository.upsertAllocation).toHaveBeenCalledWith('goal-1', 'savings-1', 200)
        })

        it('mensagem de erro diz quanto está livre', async () => {
            mockGoalRepository.sumAllocatedFromSavings.mockResolvedValueOnce(900)

            await expect(sut.allocate('user-id', 'goal-1', 'savings-1', 500)).rejects.toThrow(/Emergência tem R\$\s?100,00 livre/)
        })

        it('valor zero tira a alocação em vez de gravar', async () => {
            await sut.allocate('user-id', 'goal-1', 'savings-1', 0)

            expect(mockGoalRepository.deleteAllocation).toHaveBeenCalledWith('goal-1', 'savings-1')
            expect(mockGoalRepository.upsertAllocation).not.toHaveBeenCalled()
        })

        it('arredonda para centavos', async () => {
            mockGoalRepository.sumAllocatedFromSavings.mockResolvedValueOnce(0)

            await sut.allocate('user-id', 'goal-1', 'savings-1', 10.005)

            expect(mockGoalRepository.upsertAllocation).toHaveBeenCalledWith('goal-1', 'savings-1', 10.01)
        })

        it('recusa valor negativo', async () => {
            await expect(sut.allocate('user-id', 'goal-1', 'savings-1', -5)).rejects.toMatchObject({ statusCode: 400 })
        })

        it('recusa reserva de outro usuário com 404', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(reserve({ userId: 'other' }) as any)

            await expect(sut.allocate('user-id', 'goal-1', 'savings-1', 10)).rejects.toMatchObject({ statusCode: 404 })
            expect(mockGoalRepository.upsertAllocation).not.toHaveBeenCalled()
        })

        it('recusa objetivo de outro usuário com 404 antes de tocar na reserva', async () => {
            mockGoalRepository.findById.mockResolvedValueOnce({ ...goalRow(), userId: 'other' } as any)

            await expect(sut.allocate('user-id', 'goal-1', 'savings-1', 10)).rejects.toMatchObject({ statusCode: 404 })
            expect(mockSavingsRepository.findById).not.toHaveBeenCalled()
        })

        it('reserva que caiu abaixo do alocado não vira saldo negativo', async () => {
            mockSavingsRepository.findById.mockResolvedValueOnce(reserve({ currentAmount: D(50) }) as any)
            mockGoalRepository.sumAllocatedFromSavings.mockResolvedValueOnce(120)

            await expect(sut.allocate('user-id', 'goal-1', 'savings-1', 1)).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    describe('removeAllocation', () => {
        it('remove a alocação e devolve o objetivo', async () => {
            mockGoalRepository.findById.mockResolvedValue(goalRow() as any)

            const result = await sut.removeAllocation('user-id', 'goal-1', 'savings-1')

            expect(mockGoalRepository.deleteAllocation).toHaveBeenCalledWith('goal-1', 'savings-1')
            expect(result.currentAmount).toBe(0)
        })
    })
})
