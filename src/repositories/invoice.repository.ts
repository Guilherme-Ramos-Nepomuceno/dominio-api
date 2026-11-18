import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IInvoiceRepository } from '../types/protocols/invoice-repository.protocol'

@injectable()
export class InvoiceRepository implements IInvoiceRepository {
    async create(data: Prisma.InvoiceUncheckedCreateInput) {
        return prisma.invoice.create({ data })
    }

    async findByCardAndMonth(cardId: string, year: number, month: number) {
        return prisma.invoice.findUnique({
            where: { cardId_year_month: { cardId, year, month } },
        })
    }

    // Faturas do mês de vários cartões numa consulta só.
    async findByCardsAndMonth(cardIds: string[], year: number, month: number) {
        if (cardIds.length === 0) return []
        return prisma.invoice.findMany({ where: { cardId: { in: cardIds }, year, month } })
    }

    async findById(id: string) {
        return prisma.invoice.findUnique({ where: { id } })
    }

    async update(id: string, data: Prisma.InvoiceUncheckedUpdateInput) {
        return prisma.invoice.update({ where: { id }, data })
    }
}
