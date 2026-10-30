import { z } from 'zod'

export const suggestCategoryQuerySchema = z.object({
    // Vazia = só devolve as categorias mais usadas (sem sugestão).
    description: z.string().max(500).optional().default(''),
    type: z.enum(['INCOME', 'EXPENSE']).optional().default('EXPENSE'),
})
