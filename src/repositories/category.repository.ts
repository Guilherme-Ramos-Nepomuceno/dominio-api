import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'

@injectable()
export class CategoryRepository implements ICategoryRepository {
    async create(data: Prisma.CategoryUncheckedCreateInput) {
        return prisma.category.create({ data })
    }

    async findAll(userId: string) {
        return prisma.category.findMany({
            where: { userId },
            orderBy: { name: 'asc' },
        })
    }

    // Conta do casal: categorias das próprias transações dela, mais as dos dois
    // parceiros — necessário para resolver o categoryId das transações "isCasal"
    // agregadas de cada conta pessoal (elas apontam para categorias pessoais).
    async findAllByUserIds(userIds: string[]) {
        return prisma.category.findMany({
            where: { userId: { in: userIds } },
            orderBy: { name: 'asc' },
        })
    }

    async findById(id: string) {
        return prisma.category.findUnique({ where: { id } })
    }

    async update(id: string, data: Prisma.CategoryUncheckedUpdateInput) {
        return prisma.category.update({ where: { id }, data })
    }

    async delete(id: string) {
        return prisma.category.delete({ where: { id } })
    }

    async hasTransactions(id: string): Promise<boolean> {
        const count = await prisma.transaction.count({ where: { categoryId: id } })
        return count > 0
    }
}
