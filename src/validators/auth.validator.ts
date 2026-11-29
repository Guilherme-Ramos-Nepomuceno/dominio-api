import { z } from 'zod'

// E-mail sempre minúsculo e sem espaço: a busca e a lista ADMIN_EMAILS
// comparam assim, e um "ADMIN@..." gravado como veio passava pela checagem de
// e-mail já cadastrado e ganhava acesso de admin.
export const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido')

export const registerSchema = z.object({
    email: emailSchema,
    password: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
    name: z.string().optional(),
    // PRD-002, 5.3: sem aceite dos Termos e da Política, não há cadastro.
    acceptTerms: z.literal(true, { error: 'É preciso aceitar os Termos de uso e a Política de privacidade' }),
})

export const loginSchema = z.object({
    email: emailSchema,
    password: z.string().min(1, 'Senha é obrigatória'),
})
