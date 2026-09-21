import { z } from 'zod'

export const categorySchema = z.object({
    name: z.string().min(1),
    color: z.string().min(1),
    type: z.enum(['INCOME', 'EXPENSE']),
    icon: z.string().optional(),
    excludedFromTotals: z.boolean().optional(),
})
