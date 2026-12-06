import { injectable, inject } from 'tsyringe'
import { GroupKind } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { ICategoryGroupRepository, CategoryGroupWithCategories } from '../types/protocols/category-group-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryGroupUseCase, CategoryGroupDTO, UpdateCategoryGroupDTO } from '../types/usecases/category-group.usecase'
import { DEFAULT_GROUPS, defaultKindForCategoryName } from '../utils/category-groups'
import { DEFAULT_CATEGORIES } from '../utils/default-categories'

function toDTO(group: CategoryGroupWithCategories): CategoryGroupDTO {
    return {
        id: group.id,
        name: group.name,
        kind: group.kind,
        order: group.order,
        countsInWeeklyLimit: group.countsInWeeklyLimit,
        categoryIds: group.categories.map((c) => c.id),
    }
}

// Os 4 grupos fixos (renomeáveis) do plano do mês. Não há criar/apagar grupo:
// cada conta tem exatamente um de cada tipo, criados na primeira vez que
// alguma tela precisa deles (listar grupos, abrir o plano, criar categoria).
@injectable()
export class CategoryGroupService implements ICategoryGroupUseCase {
    constructor(
        @inject(TOKENS.CategoryGroupRepository)
        private categoryGroupRepository: ICategoryGroupRepository,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
    ) { }

    // Único lugar que cria as categorias padrão (ADR-023): no cadastro e na
    // conta do casal, nunca no front. Já saem distribuídas nos grupos do plano,
    // porque o primeiro plano (e o guiado de Planejar) precisa de categoria em
    // cada grupo.
    async createDefaultCategories(userId: string): Promise<void> {
        for (const category of DEFAULT_CATEGORIES) {
            await this.categoryRepository.create({ ...category, userId })
        }
        await this.ensureDefaultGroups(userId)
    }

    async ensureDefaultGroups(userId: string): Promise<CategoryGroupWithCategories[]> {
        const existing = await this.categoryGroupRepository.findByUserId(userId)
        if (existing.length > 0) return existing

        // skipDuplicates (unique userId+kind): duas requisições ao mesmo tempo
        // não criam grupo duplicado.
        await this.categoryGroupRepository.createMany(userId, DEFAULT_GROUPS)
        const groups = await this.categoryGroupRepository.findByUserId(userId)
        const groupIdByKind = new Map(groups.map((g) => [g.kind, g.id]))

        // Distribui só as despesas "de verdade" ainda sem grupo — receita e
        // transferência/pagamento de fatura ficam fora do plano.
        const categories = await this.categoryRepository.findAll(userId)
        const byKind = new Map<GroupKind, string[]>()
        for (const category of categories) {
            if (category.type !== 'EXPENSE' || category.groupId || category.excludedFromTotals) continue
            const kind = defaultKindForCategoryName(category.name)
            byKind.set(kind, [...(byKind.get(kind) ?? []), category.id])
        }
        for (const [kind, ids] of byKind) {
            const groupId = groupIdByKind.get(kind)
            if (groupId) await this.categoryGroupRepository.assignCategories(userId, ids, groupId)
        }

        return byKind.size > 0 ? this.categoryGroupRepository.findByUserId(userId) : groups
    }

    async list(userId: string): Promise<CategoryGroupDTO[]> {
        const groups = await this.ensureDefaultGroups(userId)
        return groups.map(toDTO)
    }

    async assertOwnGroup(userId: string, groupId: string): Promise<void> {
        const group = await this.categoryGroupRepository.findById(groupId)
        if (!group || group.userId !== userId) throw new AppError('Grupo não encontrado', 404)
    }

    async update(userId: string, id: string, data: UpdateCategoryGroupDTO): Promise<CategoryGroupDTO> {
        await this.assertOwnGroup(userId, id)
        await this.categoryGroupRepository.update(id, data)
        const groups = await this.categoryGroupRepository.findByUserId(userId)
        return toDTO(groups.find((g) => g.id === id)!)
    }

    // Mesmo critério por nome da criação dos grupos padrão: sem isso, toda
    // categoria criada depois dos grupos existirem (inclusive as padrão que o
    // front cria no primeiro acesso) caía em Estilo de vida.
    async defaultGroupIdForNewExpenseCategory(userId: string, categoryName: string): Promise<string | null> {
        const groups = await this.ensureDefaultGroups(userId)
        const kind = defaultKindForCategoryName(categoryName)
        return groups.find((g) => g.kind === kind)?.id ?? groups.find((g) => g.kind === 'LIFESTYLE')?.id ?? null
    }
}
