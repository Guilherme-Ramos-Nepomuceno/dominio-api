import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { REFUND_CATEGORY, REFUND_LOOKBACK_DAYS, RefundCandidate, isRefundCategoryName, pickRefundedPurchase } from '../utils/refund'

const DAY_MS = 24 * 60 * 60 * 1000

export interface RefundLink {
    refundId: string
    refundDate: Date
    amount: number
    purchaseId: string
    categoryId: string
}

export interface IRefundUseCase {
    ensureRefundCategory(userId: string): Promise<string>
    linkRefunds(userId: string, options?: { dryRun?: boolean; onLink?: (link: RefundLink) => void }): Promise<number>
}

// Estorno: categoria de sistema única por conta + ligação de cada estorno à
// categoria da compra estornada (de onde ele desconta nos totais).
@injectable()
export class RefundService implements IRefundUseCase {
    // Uma por conta. Se a pessoa já tinha criado uma "estorno" na mão, ela vira
    // a de sistema (mantém os lançamentos e o id) — nunca duas.
    async ensureRefundCategory(userId: string): Promise<string> {
        const existing = await prisma.category.findFirst({ where: { userId, isRefund: true }, select: { id: true } })
        if (existing) return existing.id

        const all = await prisma.category.findMany({ where: { userId }, select: { id: true, name: true, type: true } })
        const homonym = all.find((c) => isRefundCategoryName(c.name) && c.type === 'INCOME') ?? all.find((c) => isRefundCategoryName(c.name))
        if (homonym) {
            await prisma.category.update({
                where: { id: homonym.id },
                data: { ...REFUND_CATEGORY, isRefund: true, excludedFromTotals: false, groupId: null },
            })
            return homonym.id
        }

        const created = await prisma.category.create({
            data: { userId, ...REFUND_CATEGORY, isRefund: true, excludedFromTotals: false },
            select: { id: true },
        })
        return created.id
    }

    // Estornos ainda sem categoria de destino: procura a compra estornada e
    // herda a categoria dela. Sem compra encontrada, fica no balde "Estorno".
    async linkRefunds(userId: string, options: { dryRun?: boolean; onLink?: (link: RefundLink) => void } = {}): Promise<number> {
        const refunds = await prisma.transaction.findMany({
            where: { userId, refundCategoryId: null, status: { not: 'CANCELLED' }, category: { isRefund: true } },
            select: { id: true, date: true, amount: true, cardId: true, merchantKey: true },
            orderBy: { date: 'asc' },
        })
        if (refunds.length === 0) return 0

        const used = new Set<string>()
        let linked = 0
        for (const refund of refunds) {
            const rows = await prisma.transaction.findMany({
                where: {
                    userId,
                    cardId: refund.cardId,
                    type: 'EXPENSE',
                    status: { not: 'CANCELLED' },
                    date: { gte: new Date(refund.date.getTime() - REFUND_LOOKBACK_DAYS * DAY_MS), lte: refund.date },
                    category: { type: 'EXPENSE', excludedFromTotals: false, isRefund: false },
                },
                select: { id: true, date: true, amount: true, merchantKey: true, categoryId: true },
            })
            const candidates: RefundCandidate[] = rows
                .filter((r) => r.categoryId)
                .map((r) => ({ id: r.id, date: r.date, amount: Number(r.amount), merchantKey: r.merchantKey, categoryId: r.categoryId! }))
            const purchase = pickRefundedPurchase({ amount: Number(refund.amount), merchantKey: refund.merchantKey }, candidates, used)
            if (!purchase) continue
            options.onLink?.({ refundId: refund.id, refundDate: refund.date, amount: Number(refund.amount), purchaseId: purchase.id, categoryId: purchase.categoryId })
            if (!options.dryRun) await prisma.transaction.update({ where: { id: refund.id }, data: { refundCategoryId: purchase.categoryId } })
            linked++
        }
        return linked
    }
}
