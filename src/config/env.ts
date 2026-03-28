import { z } from 'zod'

const envSchema = z.object({
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(10),
    JWT_EXPIRES_IN: z.string().default('7d'),
    PORT: z.coerce.number().default(3333),
})

export const env = envSchema.parse(process.env)
