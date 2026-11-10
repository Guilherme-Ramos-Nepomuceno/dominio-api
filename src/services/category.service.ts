import { injectable, inject } from 'tsyringe'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryUseCase, CreateCategoryDTO } from '../types/usecases/category.usecase'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { ICategoryGroupUseCase } from '../types/usecases/category-group.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { isRefundCategoryName } from '../utils/refund'
import { Category } from '@prisma/client'

@injectable()
export class CategoryService implements ICategoryUseCase {
    constructor(
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository)
        private familyRepository: IFamilyRepository,
        // Opcional só pra não obrigar todo teste antigo a montar o mock — no
        // container é sempre injetado.
        @inject(TOKENS.CategoryGroupService)
        private categoryGroupService?: ICategoryGroupUseCase,
    ) { }

    // Grupo só faz sentido em despesa; o informado precisa ser da própria conta.
    private async validateGroup(userId: string, type: 'INCOME' | 'EXPENSE', groupId: string | null | undefined): Promise<void> {
        if (!groupId) return
        if (type !== 'EXPENSE') throw new AppError('Só categorias de despesa entram em um grupo do plano', 400)
        if (this.categoryGroupService) await this.categoryGroupService.assertOwnGroup(userId, groupId)
    }

    async create(userId: string, data: CreateCategoryDTO): Promise<Category> {
        await this.validateGroup(userId, data.type, data.groupId)

        // "Estorno" é de sistema e única por conta — criar outra com o mesmo
        // sentido dividiria os estornos em duas e uma delas contaria como receita.
        if (isRefundCategoryName(data.name)) {
            const all = await this.categoryRepository.findAll(userId)
            if (all.some((c: any) => c.isRefund)) throw new AppError('Já existe a categoria Estorno — use ela', 409)
        }

        // Despesa nova sem grupo informado entra em Estilo de vida (o grupo
        // "genérico") — transferência/pagamento de fatura fica fora do plano.
        let groupId = data.groupId ?? null
        if (!groupId && data.groupId === undefined && data.type === 'EXPENSE' && !data.excludedFromTotals && this.categoryGroupService) {
            groupId = await this.categoryGroupService.defaultGroupIdForNewExpenseCategory(userId, data.name)
        }

        return this.categoryRepository.create({ ...data, groupId, userId })
    }

    // Ver comentário equivalente em transaction.service.ts. Aqui não filtramos por
    // "isCasal" (categoria não tem essa tag) — precisamos de todas as categorias dos
    // dois parceiros para resolver o categoryId das transações isCasal agregadas.
    private async getPersonalSiblingIds(userId: string): Promise<string[] | null> {
        const user = await this.userRepository.findById(userId)
        if (!user || user.accountType !== 'COUPLE' || !user.familyId) return null

        const family = await this.familyRepository.findFamilyById(user.familyId)
        if (!family) return null

        return family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
    }

    async findAll(userId: string): Promise<Category[]> {
        const personalIds = await this.getPersonalSiblingIds(userId)
        if (personalIds) {
            return this.categoryRepository.findAllByUserIds([userId, ...personalIds])
        }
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
        const current = await this.findById(userId, id)
        if (data.groupId) await this.validateGroup(userId, data.type ?? current.type, data.groupId)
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
