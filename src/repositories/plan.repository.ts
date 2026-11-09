import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IPlanRepository } from '../types/protocols/plan-repository.protocol'

@injectable()
export class PlanRepository implements IPlanRepository {
    async findPlan(userId: string, year: number, month: number) {
        return prisma.monthPlan.findUnique({
            where: { userId_year_month: { userId, year, month } },
            include: { categories: true },
        })
    }

    async countPlans(userId: string): Promise<number> {
        return prisma.monthPlan.count({ where: { userId } })
    }

    async createPlan(data: Prisma.MonthPlanUncheckedCreateInput, categories: Array<{ categoryId: string; plannedVariable: number }>) {
        return prisma.monthPlan.create({
            data: {
                ...data,
                categories: { create: categories.map((c) => ({ categoryId: c.categoryId, plannedVariable: c.plannedVariable })) },
            },
            include: { categories: true },
        })
    }

    async updatePlan(id: string, data: Prisma.MonthPlanUncheckedUpdateInput) {
        return prisma.monthPlan.update({ where: { id }, data })
    }

    async upsertPlanCategories(planId: string, entries: Array<{ categoryId: string; plannedVariable: number }>) {
        if (entries.length === 0) return
        await prisma.$transaction(
            entries.map((e) =>
                prisma.monthPlanCategory.upsert({
                    where: { planId_categoryId: { planId, categoryId: e.categoryId } },
                    create: { planId, categoryId: e.categoryId, plannedVariable: e.plannedVariable },
                    update: { plannedVariable: e.plannedVariable },
                }),
            ),
        )
    }

    async fillOriginalPlannedVariable(planId: string) {
        await prisma.$executeRaw`UPDATE "MonthPlanCategory" SET "originalPlannedVariable" = "plannedVariable" WHERE "planId" = ${planId} AND "originalPlannedVariable" IS NULL`
    }

    async findWeekSaves(userId: string, fromISO: string) {
        return prisma.weekLeftoverSave.findMany({ where: { userId, weekEnd: { gte: fromISO } }, orderBy: { weekStart: 'asc' } })
    }

    async createWeekSave(data: Prisma.WeekLeftoverSaveUncheckedCreateInput) {
        return prisma.weekLeftoverSave.create({ data })
    }
}
