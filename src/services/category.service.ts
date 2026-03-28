import { injectable, inject } from 'tsyringe'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryUseCase, CreateCategoryDTO } from '../types/usecases/category.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { Category } from '@prisma/client'

@injectable()
export class CategoryService implements ICategoryUseCase {
    constructor(
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
    ) { }

    async create(userId: string, data: CreateCategoryDTO): Promise<Category> {
        return this.categoryRepository.create({ ...data, userId })
    }

    async findAll(userId: string): Promise<Category[]> {
        return this.categoryRepository.findAll(userId)
    }

    async findById(userId: string, id: string): Promise<Category> {
        const category = await this.categoryRepository.findById(id)
        if (!category || category.userId !== userId) {
            throw new AppError('Categoria não encontrada', 404)
        }
        return category
    }

    async update(userId: string, id: string, data: Partial<CreateCategoryDTO>): Promise<Category> {
        await this.findById(userId, id)
        return this.categoryRepository.update(id, data)
    }

    async delete(userId: string, id: string) {
        await this.findById(userId, id)

        const hasTransactions = await this.categoryRepository.hasTransactions(id)
        if (hasTransactions) {
            throw new AppError('Não é possível excluir uma categoria que possui transações vinculadas', 400)
        }

        return this.categoryRepository.delete(id)
    }
}
