import { z } from 'zod'

// currentAmount não entra mais: o progresso do objetivo é a soma das reservas
// alocadas nele (ver goal-allocation.ts). Campo extra é descartado pelo zod.
export const goalSchema = z.object({
    name: z.string().min(1),
    targetAmount: z.number().positive(),
    deadline: z.string().optional(),
    icon: z.string().optional(),
})

// Quanto (em reais) da reserva vai para o objetivo. Zero tira a alocação.
export const goalAllocationSchema = z.object({
    amount: z.number().min(0).max(1_000_000_000),
})
