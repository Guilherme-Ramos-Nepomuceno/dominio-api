import { CategoryGroupWithCategories } from '../protocols/category-group-repository.protocol'

export interface CategoryGroupDTO {
    id: string
    name: string
    kind: 'ESSENTIALS' | 'LIFESTYLE' | 'WISHES' | 'FUTURE'
    order: number
    countsInWeeklyLimit: boolean
    categoryIds: string[]
}

export interface UpdateCategoryGroupDTO {
    name?: string
    order?: number
    countsInWeeklyLimit?: boolean
}

export interface ICategoryGroupUseCase {
    // Cria as categorias padrão e os grupos de uma conta nova (cadastro ou
    // conta do casal). Só o backend cria dados padrão (ADR-023).
    createDefaultCategories(userId: string): Promise<void>
    // Cria os 4 grupos padrão (e distribui as categorias de despesa) se a
    // conta ainda não tem nenhum. Devolve os grupos da conta.
    ensureDefaultGroups(userId: string): Promise<CategoryGroupWithCategories[]>
    list(userId: string): Promise<CategoryGroupDTO[]>
    update(userId: string, id: string, data: UpdateCategoryGroupDTO): Promise<CategoryGroupDTO>
    // Garante que o grupo é da conta (404 senão).
    assertOwnGroup(userId: string, groupId: string): Promise<void>
    // Id do grupo Estilo de vida da conta (destino padrão de categoria nova).
    defaultGroupIdForNewExpenseCategory(userId: string, categoryName: string): Promise<string | null>
}
