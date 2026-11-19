import { z } from 'zod'
import { SAVINGS_KINDS, LEGACY_SAVINGS_KINDS, normalizeSavingsKind } from '../utils/savings-kind'

export { SAVINGS_KINDS }

// Aceita também os valores antigos (um front publicado antes ainda os envia) e
// grava sempre o grupo novo.
const kindSchema = z.enum([...SAVINGS_KINDS, ...LEGACY_SAVINGS_KINDS]).transform(normalizeSavingsKind)

export const savingsSchema = z.object({
    name: z.string().min(1),
    // 0 ou ausente = reserva sem meta.
    targetAmount: z.number().min(0).optional(),
    currentAmount: z.number().min(0).optional(),
    // Não é mais pedido: o front novo não envia. Segue aceito para quem ainda envia.
    cardId: z.string().min(1).optional(),
    icon: z.string().min(1).optional(),
    isCasal: z.boolean().optional(),
    kind: kindSchema.optional(),
})

// Fontes digitadas à mão (nome e valor) e a divisão de um investimento do banco.
export const addSourceSchema = z.object({
    savingsGoalId: z.string().min(1).optional(),
    name: z.string().min(1).max(80),
    amount: z.number().positive(),
    fromRest: z.boolean().optional(),
})

export const updateSourceSchema = z.object({
    name: z.string().min(1).max(80).optional(),
    amount: z.number().min(0).optional(),
    savingsGoalId: z.string().min(1).optional(),
})

export const investmentAllocationsSchema = z.object({
    allocations: z.array(z.object({ savingsGoalId: z.string().min(1), amount: z.number().min(0) })).max(50),
})
