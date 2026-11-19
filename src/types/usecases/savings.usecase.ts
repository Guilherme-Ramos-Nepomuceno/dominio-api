import { SavingsGoal } from '@prisma/client'
import { SavingsWithCard } from '../protocols/savings-repository.protocol'

export interface CreateSavingsDTO {
    name: string
    targetAmount?: number
    currentAmount?: number
    cardId?: string
    icon?: string
    isCasal?: boolean
    kind?: string
}

export interface ISavingsUseCase {
    create(userId: string, data: CreateSavingsDTO): Promise<SavingsWithCard>
    findAll(userId: string): Promise<SavingsWithCard[]>
    findById(userId: string, id: string): Promise<SavingsWithCard>
    update(userId: string, id: string, data: Partial<CreateSavingsDTO>): Promise<SavingsWithCard>
    delete(userId: string, id: string): Promise<SavingsGoal>
}
