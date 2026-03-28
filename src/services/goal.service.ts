import { injectable, inject } from 'tsyringe'
import { IGoalRepository } from '../types/protocols/goal-repository.protocol'
import { IGoalUseCase, CreateGoalDTO } from '../types/usecases/goal.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { Goal } from '@prisma/client'

@injectable()
export class GoalService implements IGoalUseCase {
    constructor(
        @inject(TOKENS.GoalRepository)
        private goalRepository: IGoalRepository,
    ) { }

    async create(userId: string, data: CreateGoalDTO): Promise<Goal> {
        return this.goalRepository.create({ ...data, userId })
    }

    async findAll(userId: string): Promise<Goal[]> {
        return this.goalRepository.findAll(userId)
    }

    async findById(userId: string, id: string): Promise<Goal> {
        const goal = await this.goalRepository.findById(id)
        if (!goal || goal.userId !== userId) {
            throw new AppError('Meta não encontrada', 404)
        }
        return goal
    }

    async update(userId: string, id: string, data: Partial<CreateGoalDTO>): Promise<Goal> {
        await this.findById(userId, id)
        return this.goalRepository.update(id, data)
    }

    async updateCurrentAmount(userId: string, id: string, currentAmount: number): Promise<Goal> {
        await this.findById(userId, id)
        return this.goalRepository.update(id, { currentAmount })
    }

    async delete(userId: string, id: string): Promise<void> {
        await this.findById(userId, id)
        await this.goalRepository.delete(id)
    }
}
