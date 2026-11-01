import { z } from 'zod'

// Formato do PushSubscription.toJSON() do navegador (só o que o servidor usa).
export const subscribePushSchema = z.object({
    endpoint: z.string().url().max(2000),
    keys: z.object({
        p256dh: z.string().min(1).max(500),
        auth: z.string().min(1).max(500),
    }),
})

export const unsubscribePushSchema = z.object({
    endpoint: z.string().min(1).max(2000),
})
