import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'

@injectable()
export class SavingsRepository implements ISavingsRepository {
    async create(data: Prisma.SavingsGoalUncheckedCreateInput) {
        return prisma.savingsGoal.create({
            data,
            include: { card: true },
        })
    }

    async findAll(userId: string) {
        return prisma.savingsGoal.findMany({
            where: { userId },
            include: { card: true },
            orderBy: { createdAt: 'desc' },
        })
    }

    async findById(id: string) {
        return prisma.savingsGoal.findUnique({
            where: { id },
            include: { card: true },
        })
    }

    async update(id: string, data: Prisma.SavingsGoalUncheckedUpdateInput) {
        return prisma.savingsGoal.update({
            where: { id },
            data,
            include: { card: true },
        })
    }

    async delete(id: string) {
        return prisma.savingsGoal.delete({ where: { id } })
    }

    async getTotalByUserId(userId: string): Promise<number> {
        const result = await prisma.savingsGoal.aggregate({
            where: { userId },
            _sum: { currentAmount: true },
        })
        return Number(result._sum.currentAmount || 0)
    }
}
