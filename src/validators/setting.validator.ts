import { z } from 'zod'

export const updateSettingSchema = z.object({
    currency: z.string().optional(),
    language: z.string().optional(),
    theme: z.string().optional(),
    spendingGoal: z.number().min(0).optional(),
    firstDayOfWeek: z.number().int().min(0).max(6).optional(),
    categoryGoals: z.array(z.object({
        categoryId: z.string().min(1),
        percentage: z.number().min(0).max(100),
    })).optional(),
})
