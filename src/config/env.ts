import { z } from 'zod'

const envSchema = z.object({
    DATABASE_URL: z.string().url(),
    JWT_SECRET: z.string().min(10),
    JWT_EXPIRES_IN: z.string().default('7d'),
    PORT: z.coerce.number().default(3333),
    // 32 bytes em base64 (ex: `openssl rand -base64 32`) — usada só pra
    // criptografar clientId/clientSecret da Pluggy em repouso (ver
    // src/config/crypto.ts). Cada usuário tem sua própria credencial Pluggy;
    // essa chave é a do banco de dados, não uma credencial da Pluggy em si.
    PLUGGY_CREDENTIALS_ENCRYPTION_KEY: z
        .string()
        .refine((v) => Buffer.from(v, 'base64').length === 32, 'precisa decodificar pra exatamente 32 bytes em base64'),
})

export const env = envSchema.parse(process.env)
