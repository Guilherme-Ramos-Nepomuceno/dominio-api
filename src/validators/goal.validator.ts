import { z } from 'zod'

export const goalSchema = z.object({
    name: z.string().min(1),
    targetAmount: z.number().positive(),
    currentAmount: z.number().min(0).optional(),
    deadline: z.string().optional(),
    icon: z.string().optional(),
})
