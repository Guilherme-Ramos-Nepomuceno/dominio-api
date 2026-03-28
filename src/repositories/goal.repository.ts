import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IGoalRepository } from '../types/protocols/goal-repository.protocol'

@injectable()
export class GoalRepository implements IGoalRepository {
    async create(data: Prisma.GoalUncheckedCreateInput) {
        return prisma.goal.create({ data })
    }

    async findAll(userId: string) {
        return prisma.goal.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
        })
    }

    async findById(id: string) {
        return prisma.goal.findUnique({ where: { id } })
    }

    async update(id: string, data: Prisma.GoalUncheckedUpdateInput) {
        return prisma.goal.update({ where: { id }, data })
    }

    async delete(id: string) {
        return prisma.goal.delete({ where: { id } })
    }
}
