import { z } from 'zod'

export const adminMetricsQuerySchema = z.object({
    weeks: z.coerce.number().int().min(1).max(52).default(8),
})

export const adminEventsQuerySchema = z.object({
    name: z.string().regex(/^[a-z0-9_]{2,64}$/).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
})
