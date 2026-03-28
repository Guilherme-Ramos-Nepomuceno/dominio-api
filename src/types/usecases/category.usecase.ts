import { Category } from '@prisma/client'

export interface CreateCategoryDTO {
    name: string
    color: string
    type: 'INCOME' | 'EXPENSE'
    icon?: string
}

export interface ICategoryUseCase {
    create(userId: string, data: CreateCategoryDTO): Promise<Category>
    findAll(userId: string): Promise<Category[]>
    findById(userId: string, id: string): Promise<Category>
    update(userId: string, id: string, data: Partial<CreateCategoryDTO>): Promise<Category>
    delete(userId: string, id: string): Promise<Category>
}
