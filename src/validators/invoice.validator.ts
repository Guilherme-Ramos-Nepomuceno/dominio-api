import { z } from 'zod'

export const updateInvoiceSchema = z.object({
    closingDate: z.string().datetime().optional(),
    dueDate: z.string().datetime().optional(),
})

export const moveTransactionInvoiceSchema = z.object({
    direction: z.enum(['next', 'previous']),
})
