import { z } from 'zod'

export const updateSettingSchema = z.object({
    currency: z.string().optional(),
    language: z.string().optional(),
    theme: z.string().optional(),
    spendingGoal: z.number().min(0).optional(),
})
