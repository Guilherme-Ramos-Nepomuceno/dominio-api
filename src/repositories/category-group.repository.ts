import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma, GroupKind } from '@prisma/client'
import { ICategoryGroupRepository } from '../types/protocols/category-group-repository.protocol'

@injectable()
export class CategoryGroupRepository implements ICategoryGroupRepository {
    async findByUserId(userId: string) {
        return prisma.categoryGroup.findMany({
            where: { userId },
            include: { categories: { select: { id: true } } },
            orderBy: { order: 'asc' },
        })
    }

    async findByUserIds(userIds: string[]) {
        if (userIds.length === 0) return []
        return prisma.categoryGroup.findMany({ where: { userId: { in: userIds } } })
    }

    async findById(id: string) {
        return prisma.categoryGroup.findUnique({ where: { id } })
    }

    async createMany(userId: string, groups: Array<{ kind: GroupKind; name: string; order: number; countsInWeeklyLimit: boolean }>) {
        await prisma.categoryGroup.createMany({
            data: groups.map((g) => ({ ...g, userId })),
            skipDuplicates: true,
        })
    }

    async update(id: string, data: Prisma.CategoryGroupUncheckedUpdateInput) {
        return prisma.categoryGroup.update({ where: { id }, data })
    }

    async assignCategories(userId: string, categoryIds: string[], groupId: string) {
        if (categoryIds.length === 0) return
        await prisma.category.updateMany({ where: { id: { in: categoryIds }, userId }, data: { groupId } })
    }
}
