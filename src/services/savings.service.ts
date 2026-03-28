import { injectable, inject } from 'tsyringe'
import { ISavingsRepository, SavingsWithCard } from '../types/protocols/savings-repository.protocol'
import { ISavingsUseCase, CreateSavingsDTO } from '../types/usecases/savings.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { SavingsGoal } from '@prisma/client'

@injectable()
export class SavingsService implements ISavingsUseCase {
    constructor(
        @inject(TOKENS.SavingsRepository)
        private savingsRepository: ISavingsRepository,
    ) { }

    async create(userId: string, data: CreateSavingsDTO): Promise<SavingsWithCard> {
        return this.savingsRepository.create({ ...data, userId })
    }

    async findAll(userId: string): Promise<SavingsWithCard[]> {
        return this.savingsRepository.findAll(userId)
    }

    async findById(userId: string, id: string): Promise<SavingsWithCard> {
        const savings = await this.savingsRepository.findById(id)
        if (!savings || savings.userId !== userId) {
            throw new AppError('Reserva não encontrada', 404)
        }
        return savings
    }

    async update(userId: string, id: string, data: Partial<CreateSavingsDTO>): Promise<SavingsWithCard> {
        await this.findById(userId, id)
        return this.savingsRepository.update(id, data)
    }

    async delete(userId: string, id: string): Promise<SavingsGoal> {
        await this.findById(userId, id)
        return this.savingsRepository.delete(id)
    }
}
