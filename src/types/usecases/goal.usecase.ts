import { Goal } from '@prisma/client'

export interface CreateGoalDTO {
    name: string
    targetAmount: number
    currentAmount?: number
    deadline?: Date
    icon?: string
}

export interface IGoalUseCase {
    create(userId: string, data: CreateGoalDTO): Promise<Goal>
    findAll(userId: string): Promise<Goal[]>
    findById(userId: string, id: string): Promise<Goal>
    update(userId: string, id: string, data: Partial<CreateGoalDTO>): Promise<Goal>
    updateCurrentAmount(userId: string, id: string, currentAmount: number): Promise<Goal>
    delete(userId: string, id: string): Promise<void>
}
