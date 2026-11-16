import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { looksLikeCreditCardPaymentEcho } from '../utils/pluggy-payment-echo'
import {
    BankAccountSnapshot,
    BankInvoiceData,
    BankMappingSummary,
    IBankSyncRepository,
    ReconcilableTransaction,
} from '../types/protocols/bank-sync-repository.protocol'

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
}
