import { Prisma, CategoryRule, PluggyCategoryMap } from '@prisma/client'

export interface ICategoryRuleRepository {
    findByUserId(userId: string): Promise<CategoryRule[]>
    findByMerchantKeys(userId: string, merchantKeys: string[]): Promise<CategoryRule[]>
    findById(id: string): Promise<CategoryRule | null>
    create(data: Prisma.CategoryRuleUncheckedCreateInput): Promise<CategoryRule>
    update(id: string, data: Prisma.CategoryRuleUncheckedUpdateInput): Promise<CategoryRule>
    delete(id: string): Promise<void>
    incrementHits(ids: string[]): Promise<void>
}

export interface IPluggyCategoryMapRepository {
    findByUserId(userId: string): Promise<PluggyCategoryMap[]>
    upsert(userId: string, pluggyCategory: string, categoryId: string): Promise<PluggyCategoryMap>
    delete(userId: string, pluggyCategory: string): Promise<void>
}
