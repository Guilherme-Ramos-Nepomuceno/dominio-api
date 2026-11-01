import { Prisma, CategoryGroup, GroupKind } from '@prisma/client'

export type CategoryGroupWithCategories = CategoryGroup & { categories: Array<{ id: string }> }

export interface ICategoryGroupRepository {
    // Ordenados por `order`, com os ids das categorias de cada grupo.
    findByUserId(userId: string): Promise<CategoryGroupWithCategories[]>
    // Conta do casal: grupos das contas pessoais, pra saber o tipo (kind) do
    // grupo de uma categoria de parceiro que aparece agregada.
    findByUserIds(userIds: string[]): Promise<CategoryGroup[]>
    findById(id: string): Promise<CategoryGroup | null>
    // Idempotente: ignora tipo que a conta já tem (unique userId+kind).
    createMany(userId: string, groups: Array<{ kind: GroupKind; name: string; order: number; countsInWeeklyLimit: boolean }>): Promise<void>
    update(id: string, data: Prisma.CategoryGroupUncheckedUpdateInput): Promise<CategoryGroup>
    assignCategories(userId: string, categoryIds: string[], groupId: string): Promise<void>
}
