import { z } from 'zod'
import { PROVIDER_IDS } from '../assistant/providers'

const provider = z.enum(PROVIDER_IDS as [string, ...string[]], { message: 'Provedor inválido' })
// Chave de API: texto sem espaços. O provedor confere de verdade.
const apiKey = z
    .string()
    .trim()
    .min(10, 'Parece incompleta — copie a chave inteira')
    .max(400)
    .regex(/^\S+$/, 'A chave não pode ter espaços')

export const listModelsSchema = z.object({
    provider,
    apiKey: apiKey.optional(),
})

export const saveConnectionSchema = z.object({
    provider,
    model: z.string().trim().min(1, 'Escolha um modelo').max(120),
    apiKey: apiKey.optional(),
    consent: z.literal(true, { message: 'Confirme que os dados da conta vão para o provedor escolhido' }),
})

export const chatSchema = z.object({
    conversationId: z.string().min(1).max(40).optional(),
    message: z.string().trim().min(1, 'Escreva uma mensagem').max(4000, 'Mensagem longa demais'),
})
