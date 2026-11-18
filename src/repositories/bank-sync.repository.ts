import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { looksLikeCreditCardPaymentEcho } from '../utils/pluggy-payment-echo'
import {
    BankAccountSnapshot,
    BankInvoiceData,
    BankMappingSummary,
    IBankSyncRepository,
    MergeCandidate,
    ReconcilableTransaction,
} from '../types/protocols/bank-sync-repository.protocol'
import { BankCardRow, BankMatchRow, ManualCardRow } from '../utils/card-installments'

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

@injectable()
export class BankSyncRepository implements IBankSyncRepository {
    async updateMappingSnapshot(mappingId: string, data: BankAccountSnapshot) {
        await prisma.pluggyAccountMapping.update({ where: { id: mappingId }, data })
    }

    async markMappingReconciled(mappingId: string, at: Date) {
        await prisma.pluggyAccountMapping.update({ where: { id: mappingId }, data: { invoicesReconciledAt: at } })
    }

    async updateCardFromBank(cardId: string, data: { limit?: number | null; closingDate?: number | null; dueDate?: number | null }) {
        const update = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
        if (Object.keys(update).length === 0) return
        await prisma.card.update({ where: { id: cardId }, data: update })
    }

    // Identidade da fatura é o id do banco. Na primeira vez, aproveita a fatura
    // que o app já tinha gerado pra aquele cartão+mês (mantém o id, então as
    // compras que já apontavam pra ela continuam apontando).
    async upsertBankInvoice(data: BankInvoiceData) {
        const fields = {
            closingDate: data.closingDate,
            dueDate: data.dueDate,
            bankTotal: data.bankTotal,
            bankPaidAmount: data.bankPaidAmount,
            bankMinimumPayment: data.bankMinimumPayment,
            bankPaid: data.bankPaid,
            bankSyncedAt: data.bankSyncedAt,
        }

        const byBill = await prisma.invoice.findUnique({ where: { pluggyBillId: data.pluggyBillId } })
        if (byBill) return prisma.invoice.update({ where: { id: byBill.id }, data: fields })

        const bySlot = await prisma.invoice.findUnique({
            where: { cardId_year_month: { cardId: data.cardId, year: data.year, month: data.month } },
        })
        if (bySlot) return prisma.invoice.update({ where: { id: bySlot.id }, data: { ...fields, pluggyBillId: data.pluggyBillId } })

        return prisma.invoice.create({
            data: { cardId: data.cardId, year: data.year, month: data.month, pluggyBillId: data.pluggyBillId, ...fields },
        })
    }

    async findInvoiceIdsByBillIds(billIds: string[]) {
        if (billIds.length === 0) return new Map<string, string>()
        const rows = await prisma.invoice.findMany({ where: { pluggyBillId: { in: billIds } }, select: { id: true, pluggyBillId: true } })
        return new Map(rows.map((r) => [r.pluggyBillId!, r.id]))
    }

    async findTransactionsByExternalIds(userId: string, externalIds: string[]): Promise<ReconcilableTransaction[]> {
        if (externalIds.length === 0) return []
        const rows = await prisma.transaction.findMany({
            where: { userId, externalId: { in: externalIds } },
            select: { id: true, externalId: true, cardId: true, amount: true, type: true, status: true, date: true, invoiceId: true },
        })
        return rows.map((r) => ({ ...r, externalId: r.externalId!, amount: Number(r.amount) }))
    }

    async findOldestTransactionDate(userId: string, cardId: string) {
        const row = await prisma.transaction.findFirst({
            where: { userId, cardId, externalId: { not: null } },
            orderBy: { date: 'asc' },
            select: { date: true },
        })
        return row?.date ?? null
    }

    async updateTransaction(id: string, data: { invoiceId?: string | null; amount?: number }) {
        await prisma.transaction.update({ where: { id }, data })
    }

    async settlePaidInvoices(userId: string) {
        const result = await prisma.transaction.updateMany({
            where: { userId, status: 'PENDING', type: 'EXPENSE', invoice: { bankPaid: true } },
            data: { status: 'PAID' },
        })
        return result.count
    }

    async findMappingSummariesByCardIds(cardIds: string[]): Promise<BankMappingSummary[]> {
        if (cardIds.length === 0) return []
        const rows = await prisma.pluggyAccountMapping.findMany({ where: { cardId: { in: cardIds } } })
        return rows.map((r) => ({
            cardId: r.cardId,
            paymentMethod: r.paymentMethod,
            accountType: r.accountType,
            bankBalance: num(r.bankBalance),
            creditLimit: num(r.creditLimit),
            availableCreditLimit: num(r.availableCreditLimit),
            minimumPayment: num(r.minimumPayment),
            balanceDueDate: r.balanceDueDate,
            bankSyncedAt: r.bankSyncedAt,
        }))
    }

    async sumPendingByBillId(billId: string) {
        const rows = await prisma.pluggyPendingTransaction.findMany({
            where: { pluggyBillId: billId, include: true },
            select: { amount: true, type: true },
        })
        return rows.reduce((sum, r) => sum + (r.type === 'EXPENSE' ? 1 : -1) * Number(r.amount), 0)
    }

    async sumManualByInvoiceId(invoiceId: string) {
        const result = await prisma.transaction.aggregate({
            where: { invoiceId, status: { not: 'CANCELLED' }, type: 'EXPENSE', externalId: null },
            _sum: { amount: true },
        })
        return Number(result._sum.amount ?? 0)
    }

    async sumPendingForOpenCycle(cardId: string, billId: string | null, cycleStart: Date) {
        const rows = await prisma.pluggyPendingTransaction.findMany({
            where: {
                include: true,
                accountMapping: { cardId, OR: [{ paymentMethod: 'CREDIT' }, { accountType: 'CREDIT' }] },
                OR: [
                    ...(billId ? [{ pluggyBillId: billId }] : []),
                    { pluggyBillId: null, date: { gte: cycleStart } },
                ],
            },
            select: { amount: true, type: true },
        })
        return rows.reduce((sum, r) => sum + (r.type === 'EXPENSE' ? 1 : -1) * Number(r.amount), 0)
    }

    async sumRegisteredByInvoiceId(invoiceId: string) {
        const rows = await prisma.transaction.findMany({
            where: { invoiceId, status: { not: 'CANCELLED' }, externalId: { not: null } },
            select: { amount: true, type: true, description: true, originalDescription: true, category: { select: { excludedFromTotals: true } } },
        })
        return rows.reduce((sum, r) => {
            if (r.type === 'EXPENSE') return sum + Number(r.amount)
            if (r.category?.excludedFromTotals) return sum
            // Pagamento da fatura visto de dentro do cartão, gravado com uma
            // categoria que conta como receita: não é estorno, não desconta.
            if (looksLikeCreditCardPaymentEcho({ description: r.description, descriptionRaw: r.originalDescription })) return sum
            return sum - Number(r.amount)
        }, 0)
    }

    async cardHasBankCredit(cardId: string) {
        const count = await prisma.pluggyAccountMapping.count({
            where: { cardId, OR: [{ paymentMethod: 'CREDIT' }, { accountType: 'CREDIT' }] },
        })
        return count > 0
    }

    async findBankCardRows(cardId: string, since: Date): Promise<BankCardRow[]> {
        const rows = await prisma.transaction.findMany({
            where: { cardId, externalId: { not: null }, type: 'EXPENSE', status: { not: 'CANCELLED' }, invoiceId: { not: null }, date: { gte: since } },
            select: { id: true, description: true, originalDescription: true, amount: true, invoice: { select: { year: true, month: true } } },
        })
        return rows
            .filter((r) => r.invoice)
            .map((r) => ({
                id: r.id,
                description: r.description,
                originalDescription: r.originalDescription,
                amount: Number(r.amount),
                invoiceYear: r.invoice!.year,
                invoiceMonth: r.invoice!.month,
            }))
    }

    async findManualCardRows(cardId: string, since: Date): Promise<ManualCardRow[]> {
        const rows = await prisma.transaction.findMany({
            where: { cardId, externalId: null, type: 'EXPENSE', status: { not: 'CANCELLED' }, invoice: { closingDate: { gte: since } } },
            select: { id: true, description: true, amount: true, date: true, invoiceId: true, parentId: true, installments: true, currentInstallment: true, dismissedPaymentMatchIds: true },
        })
        return rows.map((r) => ({
            id: r.id,
            description: r.description,
            amount: Number(r.amount),
            date: r.date,
            invoiceId: r.invoiceId!,
            seriesRootId: r.installments && r.installments > 1 ? (r.parentId ?? r.id) : r.id,
            dismissed: r.dismissedPaymentMatchIds,
            currentInstallment: r.currentInstallment,
            installments: r.installments,
        }))
    }

    async findBankRowsByInvoiceIds(cardId: string, invoiceIds: string[]): Promise<BankMatchRow[]> {
        if (invoiceIds.length === 0) return []
        const rows = await prisma.transaction.findMany({
            where: { cardId, externalId: { not: null }, type: 'EXPENSE', status: { not: 'CANCELLED' }, invoiceId: { in: invoiceIds } },
            select: { id: true, description: true, originalDescription: true, amount: true, date: true, invoiceId: true },
        })
        return rows.map((r) => ({ ...r, amount: Number(r.amount), invoiceId: r.invoiceId! }))
    }

    async findMergeCandidate(id: string): Promise<MergeCandidate | null> {
        const r = await prisma.transaction.findUnique({
            where: { id },
            select: {
                id: true, userId: true, cardId: true, externalId: true, type: true, status: true, description: true,
                originalDescription: true, amount: true, categoryId: true, installments: true, parentId: true,
            },
        })
        return r ? { ...r, amount: Number(r.amount) } : null
    }

    async findManualSeriesIds(userId: string, rootId: string): Promise<string[]> {
        const rows = await prisma.transaction.findMany({
            where: { userId, externalId: null, status: { not: 'CANCELLED' }, OR: [{ id: rootId }, { parentId: rootId }] },
            select: { id: true },
        })
        return rows.map((r) => r.id)
    }

    async findBankRowsByAmount(cardId: string, min: number, max: number): Promise<BankMatchRow[]> {
        const rows = await prisma.transaction.findMany({
            where: { cardId, externalId: { not: null }, type: 'EXPENSE', status: { not: 'CANCELLED' }, amount: { gte: min, lte: max } },
            select: { id: true, description: true, originalDescription: true, amount: true, date: true, invoiceId: true },
        })
        return rows.map((r) => ({ ...r, amount: Number(r.amount), invoiceId: r.invoiceId ?? '' }))
    }

    async mergeManualIntoBank(manualIds: string[], bankIds: string[], data: { description: string; categoryId: string | null }) {
        const now = new Date()
        await prisma.$transaction([
            prisma.transaction.updateMany({
                where: { id: { in: bankIds } },
                data: {
                    description: data.description,
                    ...(data.categoryId ? { categoryId: data.categoryId, categorizedBy: 'MANUAL' as const, categorizedAt: now } : {}),
                },
            }),
            // Filhas primeiro: apagar a raiz levaria as filhas junto (cascade),
            // mas aqui a série inteira já está na lista.
            prisma.transaction.deleteMany({ where: { id: { in: manualIds }, parentId: { not: null } } }),
            prisma.transaction.deleteMany({ where: { id: { in: manualIds } } }),
        ])
    }

    async addDismissedMatch(transactionIds: string[], key: string) {
        await prisma.$transaction(
            transactionIds.map((id) => prisma.transaction.update({ where: { id }, data: { dismissedPaymentMatchIds: { push: key } } })),
        )
    }
}
