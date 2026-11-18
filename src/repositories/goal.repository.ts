import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IGoalRepository } from '../types/protocols/goal-repository.protocol'

const ALLOCATIONS_INCLUDE = {
    allocations: {
        include: { savingsGoal: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'asc' as const },
    },
}

@injectable()
export class GoalRepository implements IGoalRepository {
    async create(data: Prisma.GoalUncheckedCreateInput) {
        return prisma.goal.create({ data })
    }

    async findAll(userId: string) {
        return prisma.goal.findMany({
            where: { userId },
            include: ALLOCATIONS_INCLUDE,
            orderBy: { createdAt: 'desc' },
        })
    }

    async findById(id: string) {
        return prisma.goal.findUnique({ where: { id }, include: ALLOCATIONS_INCLUDE })
    }

    async update(id: string, data: Prisma.GoalUncheckedUpdateInput) {
        return prisma.goal.update({ where: { id }, data })
    }

    async delete(id: string) {
        return prisma.goal.delete({ where: { id } })
    }

    async sumAllocatedFromSavings(savingsGoalId: string, excludeGoalId: string) {
        const result = await prisma.goalAllocation.aggregate({
            where: { savingsGoalId, NOT: { goalId: excludeGoalId } },
            _sum: { amount: true },
        })
        return Number(result._sum.amount ?? 0)
    }

    async upsertAllocation(goalId: string, savingsGoalId: string, amount: number) {
        await prisma.goalAllocation.upsert({
            where: { goalId_savingsGoalId: { goalId, savingsGoalId } },
            create: { goalId, savingsGoalId, amount },
            update: { amount },
        })
    }

    async deleteAllocation(goalId: string, savingsGoalId: string) {
        await prisma.goalAllocation.deleteMany({ where: { goalId, savingsGoalId } })
    }
}
