import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { IStatsRepository, CardScope } from '../types/protocols/stats-repository.protocol'

@injectable()
export class StatsRepository implements IStatsRepository {
    // Período do "mês" financeiro já resolvido (ver src/utils/plan-period.ts).
    async getTransactionsInPeriod(userId: string, startDate: Date, endDate: Date) {
        return prisma.transaction.findMany({
            where: {
                userId,
                date: { gte: startDate, lte: endDate },
            },
            include: { category: true, card: true, refundCategory: true },
            orderBy: { date: 'desc' },
        })
    }

    async getTransactionsInPeriodForCouple(coupleUserId: string, personalUserIds: string[], startDate: Date, endDate: Date) {
        return prisma.transaction.findMany({
            where: {
                date: { gte: startDate, lte: endDate },
                OR: [
                    { userId: coupleUserId },
                    { userId: { in: personalUserIds }, isCasal: true },
                ],
            },
            include: { category: true, card: true, refundCategory: true },
            orderBy: { date: 'desc' },
        })
    }

    // Lançamentos dos cartões que PODEM cair numa fatura: os já ligados a uma
    // das faturas pedidas, mais os sem fatura com data na janela (o cálculo
    // pelo dia de fechamento põe a compra no mês dela ou no seguinte). É um
    // superconjunto — quem chama ainda filtra cartão a cartão. Antes cada
    // cartão trazia o histórico inteiro, numa consulta por cartão.
    async getCardTransactionsForInvoices(scopes: CardScope[], invoiceIds: string[], windowStart: Date, windowEnd: Date) {
        const owned = scopes.filter((s) => s.cardIds.length > 0)
        if (owned.length === 0) return []
        return prisma.transaction.findMany({
            where: {
                OR: owned.map((s) => ({ userId: s.userId, cardId: { in: s.cardIds } })),
                AND: [{
                    OR: [
                        ...(invoiceIds.length ? [{ invoiceId: { in: invoiceIds } }] : []),
                        { invoiceId: null, date: { gte: windowStart, lt: windowEnd } },
                    ],
                }],
            },
            include: { category: true },
            // Desempate pelo id: mesma data sai sempre na mesma ordem.
            orderBy: [{ date: 'asc' }, { id: 'asc' }],
        })
    }

    // Despesa pendente por cartão (o que ainda compromete o limite), numa
    // consulta só pra todos os cartões. "Despesa" segue a categoria; sem
    // categoria, o tipo da própria transação.
    async sumPendingExpenseByCards(userId: string, cardIds: string[]): Promise<Map<string, number>> {
        if (cardIds.length === 0) return new Map()
        const rows = await prisma.transaction.groupBy({
            by: ['cardId'],
            where: {
                userId,
                cardId: { in: cardIds },
                status: 'PENDING',
                OR: [{ category: { type: 'EXPENSE' } }, { categoryId: null, type: 'EXPENSE' }],
            },
            _sum: { amount: true },
        })
        return new Map(rows.map((r) => [r.cardId!, Number(r._sum.amount ?? 0)]))
    }

    // Saldo (receitas pagas − despesas pagas) de cada conta, em 2 consultas
    // pra todos os cartões, em vez de 2 por cartão.
    async getAccountBalances(userId: string, cardIds: string[]): Promise<Map<string, number>> {
        if (cardIds.length === 0) return new Map()
        const sumBy = (type: 'INCOME' | 'EXPENSE') =>
            prisma.transaction.groupBy({
                by: ['cardId'],
                where: {
                    userId,
                    cardId: { in: cardIds },
                    status: 'PAID',
                    OR: [{ category: { type } }, { categoryId: null, type }],
                },
                _sum: { amount: true },
            })
        const [income, expense] = await Promise.all([sumBy('INCOME'), sumBy('EXPENSE')])
        const balances = new Map<string, number>(cardIds.map((id) => [id, 0]))
        for (const r of income) balances.set(r.cardId!, (balances.get(r.cardId!) ?? 0) + Number(r._sum.amount ?? 0))
        for (const r of expense) balances.set(r.cardId!, (balances.get(r.cardId!) ?? 0) - Number(r._sum.amount ?? 0))
        return balances
    }

    async getCardsByUserId(userId: string) {
        return prisma.card.findMany({
            where: { userId },
            include: { savings: true },
        })
    }

    async getSavingsTotals(userId: string): Promise<number> {
        const result = await prisma.savingsGoal.aggregate({
            where: { userId },
            _sum: { currentAmount: true },
        })
        return Number(result._sum.currentAmount || 0)
    }

    async getSavingsTotalsForCouple(coupleUserId: string, personalUserIds: string[]): Promise<number> {
        const result = await prisma.savingsGoal.aggregate({
            where: {
                OR: [
                    { userId: coupleUserId },
                    { userId: { in: personalUserIds }, isCasal: true },
                ],
            },
            _sum: { currentAmount: true },
        })
        return Number(result._sum.currentAmount || 0)
    }

    async getTransactionCreatedAtSince(userId: string, personalUserIds: string[] | null, since: Date): Promise<Date[]> {
        const rows = await prisma.transaction.findMany({
            where: {
                createdAt: { gte: since },
                status: { not: 'CANCELLED' },
                OR: personalUserIds
                    ? [{ userId }, { userId: { in: personalUserIds }, isCasal: true }]
                    : [{ userId }],
            },
            select: { createdAt: true },
        })
        return rows.map((r) => r.createdAt)
    }

    // Mesmo filtro de TransactionRepository.countUncategorized (caixa de entrada).
    async countUncategorized(userId: string): Promise<number> {
        return prisma.transaction.count({ where: { userId, categoryId: null, status: { not: 'CANCELLED' }, type: { in: ['EXPENSE', 'INCOME'] } } })
    }

    async countCategorizedSince(userId: string, since: Date): Promise<number> {
        return prisma.transaction.count({ where: { userId, categoryId: { not: null }, categorizedAt: { gte: since } } })
    }
}
