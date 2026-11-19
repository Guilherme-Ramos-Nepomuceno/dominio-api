import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import {
    ISavingsCompositionRepository,
    InvestmentWithRows,
    GoalSummary,
    SourceRow,
    ObjectiveAllocationRow,
    AdjustmentRow,
} from '../types/protocols/savings-composition-repository.protocol'

const INVESTMENT_SELECT = {
    id: true,
    name: true,
    balance: true,
    status: true,
    savingsGoalId: true,
    allocations: { select: { savingsGoalId: true, amount: true, savingsGoal: { select: { name: true } } } },
} as const

function toInvestment(row: any): InvestmentWithRows {
    return {
        id: row.id,
        name: row.name,
        balance: Number(row.balance),
        status: row.status,
        legacyGoalId: row.savingsGoalId,
        rows: row.allocations.map((a: any) => ({ goalId: a.savingsGoalId, goalName: a.savingsGoal.name, amount: Number(a.amount) })),
    }
}

function toGoal(row: any): GoalSummary {
    return { id: row.id, userId: row.userId, name: row.name, currentAmount: Number(row.currentAmount), isDefault: row.isDefault }
}

function toSource(row: any): SourceRow {
    return { id: row.id, savingsGoalId: row.savingsGoalId, userId: row.savingsGoal.userId, name: row.name, amount: Number(row.amount) }
}

@injectable()
export class SavingsCompositionRepository implements ISavingsCompositionRepository {
    async listInvestments(userId: string): Promise<InvestmentWithRows[]> {
        const rows = await prisma.pluggyInvestment.findMany({
            where: { item: { connection: { userId } } },
            select: INVESTMENT_SELECT,
            orderBy: [{ balance: 'desc' }, { name: 'asc' }],
        })
        return rows.map(toInvestment)
    }

    async getInvestment(userId: string, id: string): Promise<InvestmentWithRows | null> {
        const row = await prisma.pluggyInvestment.findFirst({
            where: { id, item: { connection: { userId } } },
            select: INVESTMENT_SELECT,
        })
        return row ? toInvestment(row) : null
    }

    // Deixa o investimento com exatamente estas partes: as que sumiram ou
    // zeraram são apagadas, as outras são criadas ou atualizadas.
    async replaceInvestmentRows(investmentId: string, rows: { goalId: string; amount: number }[]): Promise<void> {
        const keep = rows.filter((r) => r.amount > 0)
        await prisma.investmentAllocation.deleteMany({
            where: { investmentId, savingsGoalId: { notIn: keep.map((r) => r.goalId) } },
        })
        for (const row of keep) {
            await prisma.investmentAllocation.upsert({
                where: { investmentId_savingsGoalId: { investmentId, savingsGoalId: row.goalId } },
                create: { investmentId, savingsGoalId: row.goalId, amount: row.amount },
                update: { amount: row.amount },
            })
        }
    }

    async findGoals(ids: string[]): Promise<GoalSummary[]> {
        if (ids.length === 0) return []
        const rows = await prisma.savingsGoal.findMany({ where: { id: { in: ids } } })
        return rows.map(toGoal)
    }

    async findDefaultGoal(userId: string): Promise<GoalSummary | null> {
        const row = await prisma.savingsGoal.findFirst({ where: { userId, isDefault: true } })
        return row ? toGoal(row) : null
    }

    async createDefaultGoal(userId: string): Promise<GoalSummary> {
        const row = await prisma.savingsGoal.create({
            data: { userId, name: 'Guardado', kind: 'GUARDADO', isDefault: true, icon: 'PiggyBank', targetAmount: 0, currentAmount: 0 },
        })
        return toGoal(row)
    }

    async setGoalBalance(goalId: string, amount: number): Promise<void> {
        await prisma.savingsGoal.update({ where: { id: goalId }, data: { currentAmount: amount } })
    }

    async findGoalInvestmentRows(goalId: string): Promise<{ investmentId: string; amount: number }[]> {
        const rows = await prisma.investmentAllocation.findMany({ where: { savingsGoalId: goalId } })
        return rows.map((r) => ({ investmentId: r.investmentId, amount: Number(r.amount) }))
    }

    async listObjectiveAllocations(savingsGoalId: string): Promise<ObjectiveAllocationRow[]> {
        const rows = await prisma.goalAllocation.findMany({
            where: { savingsGoalId },
            select: { goalId: true, amount: true, goal: { select: { name: true } } },
        })
        return rows.map((r) => ({ goalId: r.goalId, goalName: r.goal.name, amount: Number(r.amount) }))
    }

    async setObjectiveAllocation(objectiveId: string, savingsGoalId: string, amount: number): Promise<void> {
        if (amount <= 0) {
            await prisma.goalAllocation.deleteMany({ where: { goalId: objectiveId, savingsGoalId } })
            return
        }
        await prisma.goalAllocation.update({
            where: { goalId_savingsGoalId: { goalId: objectiveId, savingsGoalId } },
            data: { amount },
        })
    }

    async listSources(savingsGoalId: string): Promise<SourceRow[]> {
        const rows = await prisma.savingsSource.findMany({
            where: { savingsGoalId },
            include: { savingsGoal: { select: { userId: true } } },
            orderBy: { createdAt: 'asc' },
        })
        return rows.map(toSource)
    }

    async findSource(id: string): Promise<SourceRow | null> {
        const row = await prisma.savingsSource.findUnique({ where: { id }, include: { savingsGoal: { select: { userId: true } } } })
        return row ? toSource(row) : null
    }

    async createSource(savingsGoalId: string, name: string, amount: number): Promise<SourceRow> {
        const row = await prisma.savingsSource.create({
            data: { savingsGoalId, name, amount },
            include: { savingsGoal: { select: { userId: true } } },
        })
        return toSource(row)
    }

    async updateSource(id: string, data: { name?: string; amount?: number; savingsGoalId?: string }): Promise<void> {
        // Sem campos (só "ainda é esse valor"), força o carimbo de atualização.
        await prisma.savingsSource.update({ where: { id }, data: { ...data, updatedAt: new Date() } })
    }

    async deleteSource(id: string): Promise<void> {
        await prisma.savingsSource.delete({ where: { id } })
    }

    async createAdjustment(userId: string, data: { investmentId: string | null; message: string; amount: number }): Promise<void> {
        await prisma.savingsAdjustment.create({ data: { userId, ...data } })
    }

    async listAdjustments(userId: string): Promise<AdjustmentRow[]> {
        const rows = await prisma.savingsAdjustment.findMany({
            where: { userId, dismissedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 20,
        })
        return rows.map((r) => ({ id: r.id, investmentId: r.investmentId, message: r.message, amount: Number(r.amount), createdAt: r.createdAt }))
    }

    async dismissAdjustment(userId: string, id: string): Promise<void> {
        await prisma.savingsAdjustment.updateMany({ where: { id, userId, dismissedAt: null }, data: { dismissedAt: new Date() } })
    }
}
