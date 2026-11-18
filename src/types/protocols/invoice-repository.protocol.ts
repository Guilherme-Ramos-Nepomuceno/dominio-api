import { Invoice, Prisma } from '@prisma/client'

export interface IInvoiceRepository {
    create(data: Prisma.InvoiceUncheckedCreateInput): Promise<Invoice>
    findByCardAndMonth(cardId: string, year: number, month: number): Promise<Invoice | null>
    findByCardsAndMonth(cardIds: string[], year: number, month: number): Promise<Invoice[]>
    findById(id: string): Promise<Invoice | null>
    update(id: string, data: Prisma.InvoiceUncheckedUpdateInput): Promise<Invoice>
}
