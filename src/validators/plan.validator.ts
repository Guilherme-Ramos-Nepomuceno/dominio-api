import { z } from 'zod'

const money = z.number().min(0).max(99_999_999)

export const updatePlanSchema = z.object({
    budgetAmount: money.nullable().optional(),
    budgetSource: z.enum(['INCOME', 'MANUAL']).optional(),
    weeklyLimitEnabled: z.boolean().optional(),
    categories: z
        .array(z.object({ categoryId: z.string().min(1), plannedVariable: money }))
        .max(500)
        .optional(),
})

export const createWishSchema = z.object({
    name: z.string().trim().min(1).max(120),
    estimatedAmount: money.positive(),
    categoryId: z.string().min(1).nullable().optional(),
    link: z.string().trim().max(2000).nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
    isCasal: z.boolean().optional(),
})

export const updateWishSchema = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    estimatedAmount: money.positive().optional(),
    actualAmount: money.nullable().optional(),
    categoryId: z.string().min(1).nullable().optional(),
    link: z.string().trim().max(2000).nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
    status: z.literal('OPEN').optional(),
})

export const reorderWishesSchema = z.object({
    ids: z.array(z.string().min(1)).min(1).max(200),
})

export const buyWishSchema = z
    .object({
        transactionId: z.string().min(1).optional(),
        transaction: z
            .object({
                amount: money.positive(),
                date: z.string().min(1),
                cardId: z.string().min(1).optional(),
                paymentMethod: z.enum(['CREDIT', 'DEBIT']).optional(),
                description: z.string().trim().max(200).optional(),
            })
            .optional(),
    })
    .refine((v) => !!v.transactionId !== !!v.transaction, { message: 'Informe transactionId OU transaction' })

export const yearMonthQuerySchema = z.object({
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
})

export const weekQuerySchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
})

export const saveWeekLeftoverSchema = z
    .object({ destination: z.enum(['GOAL', 'SAVINGS', 'WISH']), id: z.string().min(1).optional() })
    .refine((d) => d.destination === 'WISH' || !!d.id, { message: 'Escolha o objetivo ou a reserva', path: ['id'] })

export const closePlanSchema = z.object({
    wishDecisions: z
        .array(z.object({ wishId: z.string().min(1), decision: z.enum(['NEXT_MONTH', 'GOAL', 'REMOVE']) }))
        .max(200)
        .default([]),
    leftover: z
        .object({ destination: z.enum(['GOAL', 'SAVINGS']), id: z.string().min(1), amount: money.positive() })
        .optional(),
})
