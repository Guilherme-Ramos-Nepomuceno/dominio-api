import { z } from 'zod'

export const updateFamilySettingsSchema = z.object({
    coupleSplitMode: z.enum(['TOGETHER', 'PROPORTIONAL', 'HALF']),
})

export const monthParamSchema = z.string().regex(/^\d{4}-\d{2}$/)

export const createSettlementSchema = z.object({
    month: monthParamSchema,
    fromUserId: z.string().min(1),
    toUserId: z.string().min(1),
    amount: z.number().positive(),
})
