import { z } from 'zod'

export const saveCredentialsSchema = z.object({
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
})

export const addItemSchema = z.object({
    pluggyItemId: z.string().min(1),
    syncFromDate: z.string().min(1).optional(),
})

export const updateItemSchema = z.object({
    syncFromDate: z.string().min(1).nullable().optional(),
    discardExistingBefore: z.boolean().optional(),
})

export const mapAccountSchema = z.object({
    pluggyAccountId: z.string().min(1),
    cardId: z.string().min(1),
    paymentMethod: z.enum(['CREDIT', 'DEBIT']).optional(),
})

export const updatePendingSchema = z.object({
    description: z.string().min(1).optional(),
    categoryId: z.string().min(1).nullable().optional(),
    include: z.boolean().optional(),
    invoicePaymentDecision: z.enum(['YES', 'NO']).nullable().optional(),
    duplicateDecision: z.enum(['YES', 'NO']).nullable().optional(),
})

export const connectTokenSchema = z.object({
    itemId: z.string().min(1).optional(),
}).optional()

export const linkInvestmentSchema = z.object({
    savingsGoalId: z.string().min(1).nullable(),
})

export const confirmPendingSchema = z.object({
    ids: z.array(z.string().min(1)).min(1),
})
