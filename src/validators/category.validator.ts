import { z } from 'zod'

export const categorySchema = z.object({
    name: z.string().min(1),
    color: z.string().min(1),
    type: z.enum(['INCOME', 'EXPENSE']),
    icon: z.string().optional(),
    excludedFromTotals: z.boolean().optional(),
    // Grupo do plano do mês (só despesa). Ausente na criação de despesa = vai
    // pra Estilo de vida; null tira do grupo.
    groupId: z.string().min(1).nullable().optional(),
})
