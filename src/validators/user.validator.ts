import { z } from 'zod'
import { emailSchema } from './auth.validator'

export const updateProfileSchema = z.object({
    name: z.string().optional(),
    email: emailSchema.optional(),
    // Obrigatória só quando o e-mail muda (a regra fica no UserService).
    currentPassword: z.string().min(1).optional(),
})

export const deleteAccountSchema = z.object({
    password: z.string().min(1, 'Senha é obrigatória'),
})

export const acceptTermsSchema = z.object({
    version: z.string().min(1),
})
