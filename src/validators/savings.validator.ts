import { z } from 'zod'

export const savingsSchema = z.object({
    name: z.string().min(1),
    targetAmount: z.number().positive(),
    currentAmount: z.number().min(0).optional(),
    cardId: z.string().min(1),
    icon: z.string().min(1).optional(),
    isCasal: z.boolean().optional(),
})
