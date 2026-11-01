import { z } from 'zod'

export const updateCategoryGroupSchema = z.object({
    name: z.string().trim().min(1).max(60).optional(),
    order: z.number().int().min(0).max(100).optional(),
    countsInWeeklyLimit: z.boolean().optional(),
})
