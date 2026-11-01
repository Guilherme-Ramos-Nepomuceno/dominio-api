import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ICategoryRuleRepository, IPluggyCategoryMapRepository } from '../types/protocols/category-rule-repository.protocol'

@injectable()
export class CategoryRuleRepository implements ICategoryRuleRepository {
    async findByUserId(userId: string) {
        return prisma.categoryRule.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } })
    }

    async findByMerchantKeys(userId: string, merchantKeys: string[]) {
        if (merchantKeys.length === 0) return []
        return prisma.categoryRule.findMany({ where: { userId, merchantKey: { in: merchantKeys } } })
    }

    async findById(id: string) {
        return prisma.categoryRule.findUnique({ where: { id } })
    }

    async create(data: Prisma.CategoryRuleUncheckedCreateInput) {
        return prisma.categoryRule.create({ data })
    }

    async update(id: string, data: Prisma.CategoryRuleUncheckedUpdateInput) {
        return prisma.categoryRule.update({ where: { id }, data })
    }

    async delete(id: string) {
        await prisma.categoryRule.delete({ where: { id } })
    }

    async incrementHits(ids: string[]) {
        if (ids.length === 0) return
        await prisma.categoryRule.updateMany({ where: { id: { in: ids } }, data: { hits: { increment: 1 } } })
    }
}

@injectable()
export class PluggyCategoryMapRepository implements IPluggyCategoryMapRepository {
    async findByUserId(userId: string) {
        return prisma.pluggyCategoryMap.findMany({ where: { userId }, orderBy: { pluggyCategory: 'asc' } })
    }

    async upsert(userId: string, pluggyCategory: string, categoryId: string) {
        return prisma.pluggyCategoryMap.upsert({
            where: { userId_pluggyCategory: { userId, pluggyCategory } },
            create: { userId, pluggyCategory, categoryId },
            update: { categoryId },
        })
    }

    async delete(userId: string, pluggyCategory: string) {
        await prisma.pluggyCategoryMap.deleteMany({ where: { userId, pluggyCategory } })
    }
}
