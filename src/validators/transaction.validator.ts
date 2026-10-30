import { z } from 'zod'

export const transactionSchema = z.object({
    description: z.string().min(1),
    amount: z.number().positive(),
    type: z.enum(['INCOME', 'EXPENSE']),
    status: z.enum(['PAID', 'PENDING', 'CANCELLED']).optional(),
    date: z.string(),
    recurrence: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'NONE']).optional(),
    parentId: z.string().optional(),
    installments: z.number().int().positive().optional(),
    currentInstallment: z.number().int().positive().optional(),
    // Ausente ou null = lançamento sem categoria (vai pra caixa de entrada).
    categoryId: z.string().min(1).nullable().optional(),
    cardId: z.string().optional(),
    paymentMethod: z.enum(['CREDIT', 'DEBIT']).optional(),
    isCasal: z.boolean().optional(),
})
