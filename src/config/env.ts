import { z } from 'zod'

export const envSchema = z.object({
    DATABASE_URL: z.string().url(),
    // Segredo curto permite forjar tokens por força bruta (ex: `openssl rand -base64 48`).
    JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa ter pelo menos 32 caracteres'),
    JWT_EXPIRES_IN: z.string().default('7d'),
    PORT: z.coerce.number().default(3333),
    // Quantos proxies reversos ficam na frente da API (ex: 1 atrás de um load
    // balancer). Sem isso req.ip vira o IP do proxy e o rate limit por IP perde
    // o sentido. 0 = acesso direto.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    // Origens que podem chamar a API pelo navegador, separadas por vírgula.
    CORS_ORIGINS: z
        .string()
        .default('https://dominio-fawn.vercel.app,http://localhost:3001,http://localhost:3000')
        .transform((v) => v.split(',').map((origin) => origin.trim()).filter(Boolean)),
    // 32 bytes em base64 (ex: `openssl rand -base64 32`) — usada só pra
    // criptografar clientId/clientSecret da Pluggy em repouso (ver
    // src/config/crypto.ts). Cada usuário tem sua própria credencial Pluggy;
    // essa chave é a do banco de dados, não uma credencial da Pluggy em si.
    PLUGGY_CREDENTIALS_ENCRYPTION_KEY: z
        .string()
        .refine((v) => Buffer.from(v, 'base64').length === 32, 'precisa decodificar pra exatamente 32 bytes em base64'),
    // E-mails com acesso ao painel de admin (métricas de produto), separados
    // por vírgula. Vazio = ninguém é admin.
    ADMIN_EMAILS: z
        .string()
        .default('')
        .transform((v) => v.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean)),
})

export const env = envSchema.parse(process.env)
