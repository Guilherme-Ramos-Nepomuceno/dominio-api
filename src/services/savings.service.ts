import { injectable, inject } from 'tsyringe'
import { ISavingsRepository, SavingsWithCard } from '../types/protocols/savings-repository.protocol'
import { ISavingsUseCase, CreateSavingsDTO } from '../types/usecases/savings.usecase'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { SavingsGoal } from '@prisma/client'

@injectable()
export class SavingsService implements ISavingsUseCase {
    constructor(
        @inject(TOKENS.SavingsRepository)
        private savingsRepository: ISavingsRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository)
        private familyRepository: IFamilyRepository,
    ) { }

    // Ver comentário equivalente em transaction.service.ts.
    private async getPersonalSiblingIds(userId: string): Promise<string[] | null> {
        const user = await this.userRepository.findById(userId)
        if (!user || user.accountType !== 'COUPLE' || !user.familyId) return null

        const family = await this.familyRepository.findFamilyById(user.familyId)
        if (!family) return null

        return family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
    }

    // Só cartões com débito (débito puro ou combinado com crédito) podem
    // guardar reservas — um cartão só-crédito não tem saldo próprio pra isso.
    private async assertDebitCapableCard(userId: string, cardId: string): Promise<void> {
        const card = await this.cardRepository.findById(cardId)
        if (!card || card.userId !== userId) {
            throw new AppError('Cartão não encontrado', 404)
        }
        if (!card.hasDebit) {
            throw new AppError('Reservas só podem ser vinculadas a um cartão com débito.', 400)
        }
    }

    async create(userId: string, data: CreateSavingsDTO): Promise<SavingsWithCard> {
        await this.assertDebitCapableCard(userId, data.cardId)
        return this.savingsRepository.create({ ...data, userId })
    }

    async findAll(userId: string): Promise<SavingsWithCard[]> {
        const personalIds = await this.getPersonalSiblingIds(userId)
        if (personalIds) {
            return this.savingsRepository.findAllForCouple(userId, personalIds)
        }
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
        if (data.cardId) await this.assertDebitCapableCard(userId, data.cardId)
        return this.savingsRepository.update(id, data)
    }

    async delete(userId: string, id: string): Promise<SavingsGoal> {
        await this.findById(userId, id)
        return this.savingsRepository.delete(id)
    }
}
