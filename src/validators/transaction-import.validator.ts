import { z } from 'zod'

export const importPreviewSchema = z.object({
    cardId: z.string().min(1),
    paymentMethod: z.enum(['CREDIT', 'DEBIT']).optional(),
})

export const confirmImportRowSchema = z.object({
    externalId: z.string().min(1),
    date: z.string(),
    amount: z.number().positive(),
    type: z.enum(['INCOME', 'EXPENSE']),
    originalDescription: z.string().min(1),
    description: z.string().min(1),
    // Ausente/null = cria sem categoria (caixa de entrada).
    categoryId: z.string().min(1).nullable().optional(),
    installments: z.number().int().positive().optional(),
    currentInstallment: z.number().int().positive().optional(),
    settlePendingId: z.string().min(1).optional(),
})

export const confirmImportSchema = z.object({
    cardId: z.string().min(1),
    paymentMethod: z.enum(['CREDIT', 'DEBIT']).optional(),
    rows: z.array(confirmImportRowSchema).min(1),
})
