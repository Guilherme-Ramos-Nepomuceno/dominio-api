import { z } from 'zod'

export const cardBaseSchema = z.object({
    name: z.string().min(1),
    bankName: z.string().min(1),
    lastDigits: z.string().length(4),
    hasCredit: z.boolean(),
    hasDebit: z.boolean(),
    kind: z.enum(['CARD', 'CHECKING', 'SAVINGS']).optional(),
    color: z.string().min(1),
    limit: z.number().optional(),
    dueDate: z.number().min(1).max(31).optional(),
    closingDate: z.number().min(1).max(31).optional(),
})

// Usado na criação: exige pelo menos crédito ou débito, e impede conta
// corrente/poupança com crédito (elas são sempre só débito).
export const cardSchema = cardBaseSchema
    .refine((data) => data.hasCredit || data.hasDebit, {
        message: 'O cartão precisa ser crédito, débito, ou ambos.',
        path: ['hasCredit'],
    })
    .refine((data) => !(data.kind && data.kind !== 'CARD' && data.hasCredit), {
        message: 'Conta corrente/poupança não pode ter crédito.',
        path: ['kind'],
    })

// Usado na atualização (campos parciais) — sem as validações cruzadas acima,
// mesmo padrão do resto do backend (ex: savingsSchema.partial()).
export const cardUpdateSchema = cardBaseSchema.partial()

export const mergeCardSchema = z.object({
    mergeCardId: z.string().min(1),
})
