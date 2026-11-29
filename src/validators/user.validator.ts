import { z } from 'zod'
import { emailSchema } from './auth.validator'

export const updateProfileSchema = z.object({
    name: z.string().optional(),
    email: emailSchema.optional(),
})

export const deleteAccountSchema = z.object({
    password: z.string().min(1, 'Senha é obrigatória'),
})

export const acceptTermsSchema = z.object({
    version: z.string().min(1),
})
