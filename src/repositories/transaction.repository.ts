import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma, CategorizedBy } from '@prisma/client'
import { ITransactionRepository, TransactionFilters, PendingBillForMatching, BankPaymentCandidate } from '../types/protocols/transaction-repository.protocol'

@injectable()
export class TransactionRepository implements ITransactionRepository {
    async create(data: Prisma.TransactionUncheckedCreateInput) {
        return prisma.transaction.create({
            data,
            include: { category: true, card: true },
        })
    }

    private applyCommonFilters(where: Prisma.TransactionWhereInput, filters: Omit<TransactionFilters, 'userId'>): void {
        if (filters.dateFrom || filters.dateTo) {
            where.date = { ...(filters.dateFrom && { gte: filters.dateFrom }), ...(filters.dateTo && { lte: filters.dateTo }) }
        } else if (filters.month) {
            const [year, month] = filters.month.split('-').map(Number)
            const startDate = new Date(year, month - 1, 1)
            const endDate = new Date(year, month, 0, 23, 59, 59, 999)
            where.date = { gte: startDate, lte: endDate }
        }

        if (filters.type) where.type = filters.type
        if (filters.status) where.status = filters.status
        if (filters.cardId) where.cardId = filters.cardId
        if (filters.categoryId) where.categoryId = filters.categoryId
    }

    private ownWhere(filters: TransactionFilters): Prisma.TransactionWhereInput {
        const where: Prisma.TransactionWhereInput = { userId: filters.userId }
        this.applyCommonFilters(where, filters)
        return where
    }

    // Conta do casal: mostra as transações lançadas diretamente nela, mais as
    // transações marcadas como "isCasal" nas contas pessoais dos dois parceiros —
    // já que o casal pode não ter cartão/conta conjunta para tudo.
    private coupleWhere(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>): Prisma.TransactionWhereInput {
        const where: Prisma.TransactionWhereInput = {
            OR: [
                { userId: coupleUserId },
                { userId: { in: personalUserIds }, isCasal: true },
            ],
        }
        this.applyCommonFilters(where, filters)
        return where
    }

    async findAll(filters: TransactionFilters) {
        return prisma.transaction.findMany({
            where: this.ownWhere(filters),
            include: { category: true, card: true, children: true },
            orderBy: { date: 'desc' },
        })
    }

    async findAllForCouple(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>) {
        return prisma.transaction.findMany({
            where: this.coupleWhere(coupleUserId, personalUserIds, filters),
            include: { category: true, card: true, children: true },
            orderBy: { date: 'desc' },
        })
    }

    // Versões "enxutas": só os campos da própria transação, sem categoria,
    // cartão e filhos. O app já carrega categorias e cartões à parte e cruza
    // pelos ids — com tudo junto, cada item vinha com o dobro do tamanho e a
    // lista custava 3 consultas a mais no banco.
    async findAllCompact(filters: TransactionFilters) {
        return prisma.transaction.findMany({ where: this.ownWhere(filters), orderBy: { date: 'desc' } })
    }

    async findAllForCoupleCompact(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>) {
        return prisma.transaction.findMany({ where: this.coupleWhere(coupleUserId, personalUserIds, filters), orderBy: { date: 'desc' } })
    }

    async findById(id: string) {
        return prisma.transaction.findUnique({
            where: { id },
            include: { category: true, card: true, children: true },
        })
    }

    async findSummariesByIds(ids: string[]) {
        if (ids.length === 0) return []
        return prisma.transaction.findMany({
            where: { id: { in: ids } },
            select: { id: true, description: true, date: true, status: true },
        })
    }

    async findByParentId(parentId: string) {
        return prisma.transaction.findMany({
            where: { parentId },
            include: { category: true, card: true },
            orderBy: { date: 'asc' },
        })
    }

    async findPendingByUserId(userId: string) {
        return prisma.transaction.findMany({
            where: { userId, status: 'PENDING' },
            include: { category: true, card: true },
            orderBy: { date: 'asc' },
        })
    }

    async findByCardAndMonth(cardId: string, userId: string) {
        return prisma.transaction.findMany({
            where: { cardId, userId },
            include: { category: true, card: true },
            orderBy: { date: 'asc' },
        })
    }

    async update(id: string, data: Prisma.TransactionUncheckedUpdateInput) {
        return prisma.transaction.update({
            where: { id },
            data,
            include: { category: true, card: true },
        })
    }

    async updateMany(ids: string[], data: Prisma.TransactionUncheckedUpdateInput) {
        return prisma.transaction.updateMany({
            where: { id: { in: ids } },
            data,
        })
    }

    async reassignCard(userId: string, fromCardId: string, toCardId: string) {
        return prisma.transaction.updateMany({
            where: { userId, cardId: fromCardId },
            data: { cardId: toCardId },
        })
    }

    async cancelSeriesFrom(userId: string, headId: string, fromDate: Date) {
        return prisma.transaction.updateMany({
            where: {
                userId,
                OR: [{ id: headId }, { parentId: headId }],
                date: { gte: fromDate },
                status: { not: 'CANCELLED' },
            },
            data: { status: 'CANCELLED' },
        })
    }

    async delete(id: string) {
        return prisma.transaction.delete({ where: { id } })
    }

    async findIgnoredExternalIds(userId: string, externalIds: string[]): Promise<string[]> {
        if (externalIds.length === 0) return []
        const rows = await prisma.pluggyIgnoredTransaction.findMany({
            where: { userId, externalId: { in: externalIds } },
            select: { externalId: true },
        })
        return rows.map((r) => r.externalId)
    }

    async ignoreExternalIds(userId: string, externalIds: string[]) {
        if (externalIds.length === 0) return
        await prisma.pluggyIgnoredTransaction.createMany({
            data: Array.from(new Set(externalIds)).map((externalId) => ({ userId, externalId })),
            skipDuplicates: true,
        })
    }

    async deleteAllByUserId(userId: string) {
        return prisma.transaction.deleteMany({ where: { userId } })
    }

    async countByCategory(categoryId: string): Promise<number> {
        return prisma.transaction.count({ where: { categoryId } })
    }

    async findExistingExternalIds(userId: string, externalIds: string[]): Promise<string[]> {
        if (externalIds.length === 0) return []
        const found = await prisma.transaction.findMany({
            where: { userId, externalId: { in: externalIds } },
            select: { externalId: true },
        })
        return found.map((f) => f.externalId).filter((id): id is string => !!id)
    }

    async findMostRecentByOriginalDescriptions(userId: string, originalDescriptions: string[]): Promise<Array<{ originalDescription: string; description: string; categoryId: string; type: 'INCOME' | 'EXPENSE' }>> {
        if (originalDescriptions.length === 0) return []
        const found = await prisma.transaction.findMany({
            // Só o que já foi classificado serve de histórico — lançamento sem
            // categoria (caixa de entrada) não tem o que sugerir.
            where: { userId, originalDescription: { in: originalDescriptions }, categoryId: { not: null } },
            select: { originalDescription: true, description: true, categoryId: true, type: true },
            orderBy: { date: 'desc' },
        })
        // Uma linha por originalDescription+tipo — mantém só a mais recente (a
        // lista já vem ordenada por data desc, então o primeiro encontro é o
        // mais novo). Separar por tipo evita sugerir categoria de despesa pra um
        // estorno (receita) com a mesma descrição.
        const seen = new Map<string, { originalDescription: string; description: string; categoryId: string; type: 'INCOME' | 'EXPENSE' }>()
        for (const row of found) {
            if (!row.originalDescription || !row.categoryId) continue
            const key = `${row.type}:${row.originalDescription}`
            if (!seen.has(key)) {
                seen.set(key, { originalDescription: row.originalDescription, description: row.description, categoryId: row.categoryId, type: row.type })
            }
        }
        return Array.from(seen.values())
    }

    async countCategoriesByMerchantKeys(userId: string, merchantKeys: string[], since: Date) {
        if (merchantKeys.length === 0) return []
        const rows = await prisma.transaction.groupBy({
            by: ['merchantKey', 'categoryId', 'type'],
            where: {
                userId,
                merchantKey: { in: merchantKeys },
                categoryId: { not: null },
                status: { not: 'CANCELLED' },
                date: { gte: since },
            },
            _count: { _all: true },
        })
        return rows
            .filter((r) => r.merchantKey && r.categoryId)
            .map((r) => ({ merchantKey: r.merchantKey!, categoryId: r.categoryId!, type: r.type, count: r._count._all }))
    }

    async findCategorizedSince(userId: string, type: 'INCOME' | 'EXPENSE', since: Date, limit: number) {
        const rows = await prisma.transaction.findMany({
            where: { userId, type, categoryId: { not: null }, createdAt: { gte: since } },
            select: { categoryId: true, createdAt: true, externalId: true, parentId: true },
            orderBy: { createdAt: 'desc' },
            take: limit,
        })
        // manual = registrado à mão (não veio de extrato/Pluggy nem de uma série):
        // só nesses o createdAt diz a hora em que a pessoa gastou.
        return rows
            .filter((r) => r.categoryId)
            .map((r) => ({ categoryId: r.categoryId!, createdAt: r.createdAt, manual: !r.externalId && !r.parentId }))
    }

    async countByCategoryForType(userId: string, type: 'INCOME' | 'EXPENSE') {
        const rows = await prisma.transaction.groupBy({
            by: ['categoryId'],
            where: { userId, type, categoryId: { not: null } },
            _count: { _all: true },
        })
        return rows
            .filter((r) => r.categoryId)
            .map((r) => ({ categoryId: r.categoryId!, count: r._count._all }))
            .sort((a, b) => b.count - a.count)
    }

    async findMostRecentByDescriptionPrefixes(userId: string, prefixes: string[]): Promise<Array<{ prefix: string; categoryId: string }>> {
        if (prefixes.length === 0) return []
        const found = await prisma.transaction.findMany({
            where: {
                userId,
                categoryId: { not: null },
                OR: prefixes.map((prefix) => ({ originalDescription: { startsWith: `${prefix}*`, mode: 'insensitive' } })),
            },
            select: { originalDescription: true, categoryId: true },
            orderBy: { date: 'desc' },
        })
        // Uma linha por prefixo — mantém só a mais recente (a lista já vem
        // ordenada por data desc, então o primeiro encontro é o mais novo).
        const seen = new Map<string, { prefix: string; categoryId: string }>()
        for (const prefix of prefixes) {
            const match = found.find((r) => r.originalDescription?.toLowerCase().startsWith(`${prefix.toLowerCase()}*`))
            if (match?.categoryId) seen.set(prefix, { prefix, categoryId: match.categoryId })
        }
        return Array.from(seen.values())
    }

    // Caixa de entrada: lançamentos de receita/despesa sem categoria e não
    // cancelados — mesmo filtro em findUncategorized e countUncategorized.
    private uncategorizedWhere(userId: string): Prisma.TransactionWhereInput {
        return { userId, categoryId: null, status: { not: 'CANCELLED' }, type: { in: ['EXPENSE', 'INCOME'] } }
    }

    async findUncategorized(userId: string, limit: number) {
        const rows = await prisma.transaction.findMany({
            where: this.uncategorizedWhere(userId),
            select: {
                id: true,
                description: true,
                originalDescription: true,
                merchantKey: true,
                amount: true,
                date: true,
                type: true,
                cardId: true,
                paymentMethod: true,
            },
            orderBy: { date: 'desc' },
            take: limit,
        })
        return rows.map((r) => ({ ...r, amount: Number(r.amount) }))
    }

    async countUncategorized(userId: string): Promise<number> {
        return prisma.transaction.count({ where: this.uncategorizedWhere(userId) })
    }

    async findOwnershipByIds(ids: string[]) {
        if (ids.length === 0) return []
        return prisma.transaction.findMany({
            where: { id: { in: ids } },
            select: { id: true, userId: true, type: true, merchantKey: true, description: true },
        })
    }

    async findLastManualByMerchantKey(userId: string, merchantKey: string, limit: number) {
        return prisma.transaction.findMany({
            where: { userId, merchantKey, categorizedBy: 'MANUAL', categoryId: { not: null } },
            select: { id: true, categoryId: true, description: true },
            orderBy: [{ categorizedAt: 'desc' }, { updatedAt: 'desc' }],
            take: limit,
        })
    }

    async findManualCategorizedWithMerchant(userId: string, limit: number) {
        return prisma.transaction.findMany({
            where: { userId, categorizedBy: 'MANUAL', categoryId: { not: null }, merchantKey: { not: null }, status: { not: 'CANCELLED' } },
            select: { merchantKey: true, categoryId: true, description: true },
            orderBy: [{ categorizedAt: 'desc' }, { date: 'desc' }],
            take: limit,
        })
    }

    async setCategoryForUser(userId: string, ids: string[], categoryId: string, categorizedBy: CategorizedBy) {
        return prisma.transaction.updateMany({
            where: { id: { in: ids }, userId },
            data: { categoryId, categorizedBy, categorizedAt: new Date() },
        })
    }

    async findPendingCandidatesByCard(
        userId: string,
        cardId: string,
        type: 'INCOME' | 'EXPENSE',
        monthStart: Date,
        monthEnd: Date,
    ): Promise<Array<{ id: string; description: string; amount: number }>> {
        const found = await prisma.transaction.findMany({
            where: { userId, cardId, type, status: 'PENDING', date: { gte: monthStart, lte: monthEnd } },
            select: { id: true, description: true, amount: true },
        })
        return found.map((f) => ({ id: f.id, description: f.description, amount: Number(f.amount) }))
    }

    async findManualTransferDuplicate(userId: string, cardId: string, amount: number, date: Date, toleranceDays: number) {
        const from = new Date(date)
        from.setDate(from.getDate() - toleranceDays)
        const to = new Date(date)
        to.setDate(to.getDate() + toleranceDays)

        return prisma.transaction.findFirst({
            where: {
                userId,
                cardId,
                amount,
                externalId: null,
                status: 'PAID',
                date: { gte: from, lte: to },
                category: { excludedFromTotals: true },
            },
            select: { id: true, description: true, date: true },
        })
    }

    async findPendingBillsForMatching(userId: string, from: Date, to: Date): Promise<PendingBillForMatching[]> {
        const rows = await prisma.transaction.findMany({
            where: {
                userId,
                status: 'PENDING',
                date: { gte: from, lte: to },
                invoiceId: null,
                OR: [{ paymentMethod: null }, { paymentMethod: 'DEBIT' }],
            },
            select: { id: true, description: true, amount: true, date: true, type: true, cardId: true, categoryId: true, dismissedPaymentMatchIds: true, card: { select: { hasCredit: true, hasDebit: true } } },
        })
        return rows
            // Cartão só-crédito: tudo nele é fatura, não conta a pagar avulsa.
            .filter((r) => !(r.card?.hasCredit && !r.card.hasDebit))
            .map(({ card: _card, ...r }) => ({ ...r, amount: Number(r.amount) }))
    }

    async findBankPaymentCandidates(userId: string, from: Date, to: Date): Promise<BankPaymentCandidate[]> {
        const rows = await prisma.transaction.findMany({
            where: {
                userId,
                status: 'PAID',
                externalId: { not: null },
                date: { gte: from, lte: to },
                invoiceId: null,
                parentId: null,
                recurrence: 'NONE',
                AND: [
                    { OR: [{ paymentMethod: null }, { paymentMethod: 'DEBIT' }] },
                    { OR: [{ categoryId: null }, { category: { excludedFromTotals: false } }] },
                ],
            },
            select: {
                id: true, description: true, originalDescription: true, amount: true, date: true, type: true,
                cardId: true, paymentMethod: true, externalId: true, categoryId: true, card: { select: { name: true } },
            },
        })
        return rows.map(({ card, ...r }) => ({ ...r, amount: Number(r.amount), externalId: r.externalId!, cardName: card?.name ?? null }))
    }

    async settlePendingWithBankTransaction(
        pendingId: string,
        bankTransactionId: string,
        data: { amount: number; date: Date; cardId: string | null; paymentMethod: 'CREDIT' | 'DEBIT' | null; externalId: string; originalDescription: string | null; categoryId?: string },
    ) {
        const { categoryId, ...rest } = data
        // Apaga antes de gravar: externalId é único por pessoa.
        await prisma.$transaction([
            prisma.transaction.delete({ where: { id: bankTransactionId } }),
            prisma.transaction.update({
                where: { id: pendingId },
                data: {
                    ...rest,
                    status: 'PAID',
                    dismissedPaymentMatchIds: [],
                    ...(categoryId ? { categoryId, categorizedBy: 'MANUAL' as CategorizedBy, categorizedAt: new Date() } : {}),
                },
            }),
        ])
    }

    async addDismissedPaymentMatch(pendingId: string, bankTransactionId: string) {
        await prisma.transaction.update({
            where: { id: pendingId },
            data: { dismissedPaymentMatchIds: { push: bankTransactionId } },
        })
    }
}
