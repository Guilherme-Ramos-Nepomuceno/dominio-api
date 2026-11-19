import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'

// Investimentos do banco ligados: com algum, o saldo da reserva vem do banco.
// Alocações: quanto desta reserva vai para cada objetivo (a tela mostra o livre).
const SAVINGS_INCLUDE = {
    card: true,
    pluggyInvestments: { select: { id: true, name: true } },
    goalAllocations: { select: { goalId: true, amount: true, goal: { select: { id: true, name: true } } } },
    // Composição do saldo: partes de investimentos do banco e fontes digitadas.
    investmentAllocations: { select: { amount: true, investment: { select: { id: true, name: true } } } },
    sources: { select: { id: true, name: true, amount: true, updatedAt: true }, orderBy: { createdAt: 'asc' as const } },
} as const

@injectable()
export class SavingsRepository implements ISavingsRepository {
    async create(data: Prisma.SavingsGoalUncheckedCreateInput) {
        return prisma.savingsGoal.create({
            data,
            include: SAVINGS_INCLUDE,
        })
    }

    async findAll(userId: string) {
        return prisma.savingsGoal.findMany({
            where: { userId },
            include: SAVINGS_INCLUDE,
            orderBy: { createdAt: 'desc' },
        })
    }

    // Conta do casal: reservas próprias dela, mais as reservas pessoais de cada
    // parceiro marcadas como "isCasal" (entram inteiras, com todo o histórico).
    async findAllForCouple(coupleUserId: string, personalUserIds: string[]) {
        return prisma.savingsGoal.findMany({
            where: {
                OR: [
                    { userId: coupleUserId },
                    { userId: { in: personalUserIds }, isCasal: true },
                ],
            },
            include: SAVINGS_INCLUDE,
            orderBy: { createdAt: 'desc' },
        })
    }

    async findById(id: string) {
        return prisma.savingsGoal.findUnique({
            where: { id },
            include: SAVINGS_INCLUDE,
        })
    }

    async update(id: string, data: Prisma.SavingsGoalUncheckedUpdateInput) {
        return prisma.savingsGoal.update({
            where: { id },
            data,
            include: SAVINGS_INCLUDE,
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

    async reassignCard(userId: string, fromCardId: string, toCardId: string) {
        return prisma.savingsGoal.updateMany({
            where: { userId, cardId: fromCardId },
            data: { cardId: toCardId },
        })
    }
}
