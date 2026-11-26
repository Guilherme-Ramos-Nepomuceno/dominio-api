import { z } from 'zod'
import { emailSchema } from './auth.validator'

export const updateProfileSchema = z.object({
    name: z.string().optional(),
    email: emailSchema.optional(),
})
