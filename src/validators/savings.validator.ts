import { z } from 'zod'

// Tipos de reserva (Emergência, Viagem...). Lista fixa: o front mostra o rótulo.
export const SAVINGS_KINDS = ['EMERGENCIA', 'VIAGEM', 'CURTO_PRAZO', 'LONGO_PRAZO', 'OUTRO'] as const

export const savingsSchema = z.object({
    name: z.string().min(1),
    targetAmount: z.number().positive(),
    currentAmount: z.number().min(0).optional(),
    cardId: z.string().min(1),
    icon: z.string().min(1).optional(),
    isCasal: z.boolean().optional(),
    kind: z.enum(SAVINGS_KINDS).optional(),
})
