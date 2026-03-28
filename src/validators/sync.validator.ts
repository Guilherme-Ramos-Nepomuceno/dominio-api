import { z } from 'zod'

export const syncMutationSchema = z.object({
    entity: z.enum(['transaction', 'card', 'category', 'goal', 'savingsGoal', 'setting']),
    action: z.enum(['create', 'update', 'delete']),
    data: z.any(),
    id: z.string().optional(),
})

export const bulkSyncSchema = z.array(syncMutationSchema)
