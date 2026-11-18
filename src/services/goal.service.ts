import { injectable, inject } from 'tsyringe'
import { IGoalRepository, GoalWithAllocations } from '../types/protocols/goal-repository.protocol'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'
import { IGoalUseCase, CreateGoalDTO, GoalView } from '../types/usecases/goal.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { freeInSavings, formatBRL, roundMoney, sumAmounts } from '../utils/goal-allocation'

// Monta o que a tela recebe: o progresso é a soma das alocações de reserva.
function toGoalView(goal: GoalWithAllocations): GoalView {
    const { allocations, ...fields } = goal
    return {
        ...fields,
        targetAmount: Number(goal.targetAmount),
        currentAmount: sumAmounts(allocations),
        allocations: allocations.map((a) => ({
            savingsGoalId: a.savingsGoalId,
            name: a.savingsGoal.name,
            amount: Number(a.amount),
        })),
    }
}

@injectable()
export class GoalService implements IGoalUseCase {
    constructor(
        @inject(TOKENS.GoalRepository)
        private goalRepository: IGoalRepository,
        @inject(TOKENS.SavingsRepository)
        private savingsRepository: ISavingsRepository,
    ) { }

    async create(userId: string, data: CreateGoalDTO): Promise<GoalView> {
        const created = await this.goalRepository.create({ ...data, userId })
        return toGoalView({ ...created, allocations: [] })
    }

    async findAll(userId: string): Promise<GoalView[]> {
        const goals = await this.goalRepository.findAll(userId)
        return goals.map(toGoalView)
    }

    async findById(userId: string, id: string): Promise<GoalView> {
        return toGoalView(await this.loadOwned(userId, id))
    }

    private async loadOwned(userId: string, id: string): Promise<GoalWithAllocations> {
        const goal = await this.goalRepository.findById(id)
        if (!goal || goal.userId !== userId) {
            throw new AppError('Meta não encontrada', 404)
        }
        return goal
    }

    async update(userId: string, id: string, data: Partial<CreateGoalDTO>): Promise<GoalView> {
        await this.loadOwned(userId, id)
        await this.goalRepository.update(id, data)
        return this.findById(userId, id)
    }

    async delete(userId: string, id: string): Promise<void> {
        await this.loadOwned(userId, id)
        await this.goalRepository.delete(id)
    }

    // Separa `amount` da reserva para o objetivo. Zero tira a separação.
    // O que a reserva dá a todos os objetivos somados não passa do saldo dela.
    async allocate(userId: string, goalId: string, savingsGoalId: string, amount: number): Promise<GoalView> {
        await this.loadOwned(userId, goalId)
        const savings = await this.savingsRepository.findById(savingsGoalId)
        if (!savings || savings.userId !== userId) {
            throw new AppError('Reserva não encontrada', 404)
        }

        const value = roundMoney(amount)
        if (!Number.isFinite(value) || value < 0) {
            throw new AppError('Valor inválido', 400)
        }

        if (value === 0) {
            await this.goalRepository.deleteAllocation(goalId, savingsGoalId)
        } else {
            const otherGoals = await this.goalRepository.sumAllocatedFromSavings(savingsGoalId, goalId)
            const free = freeInSavings(savings.currentAmount, otherGoals)
            if (value > free + 0.000001) {
                throw new AppError(`${savings.name} tem ${formatBRL(free)} livre para objetivos.`, 400)
            }
            await this.goalRepository.upsertAllocation(goalId, savingsGoalId, value)
        }

        return this.findById(userId, goalId)
    }

    async removeAllocation(userId: string, goalId: string, savingsGoalId: string): Promise<GoalView> {
        await this.loadOwned(userId, goalId)
        await this.goalRepository.deleteAllocation(goalId, savingsGoalId)
        return this.findById(userId, goalId)
    }
}
