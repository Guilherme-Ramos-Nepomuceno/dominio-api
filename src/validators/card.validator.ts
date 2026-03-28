import { z } from 'zod'

export const cardSchema = z.object({
    name: z.string().min(1),
    bankName: z.string().min(1),
    lastDigits: z.string().length(4),
    type: z.enum(['CREDIT', 'DEBIT']),
    color: z.string().min(1),
    limit: z.number().optional(),
    dueDate: z.number().min(1).max(31).optional(),
})
