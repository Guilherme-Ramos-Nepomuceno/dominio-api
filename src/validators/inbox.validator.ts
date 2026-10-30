import { z } from 'zod'

export const categorizeSchema = z.object({
    transactionIds: z.array(z.string().min(1)).min(1).max(500),
    categoryId: z.string().min(1),
})
