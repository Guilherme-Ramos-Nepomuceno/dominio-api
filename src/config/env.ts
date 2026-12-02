import { z } from 'zod'

// Variável opcional: vazia conta como ausente (o .env.example deixa em branco).
const optionalString = z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : undefined))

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
    // 32 bytes em base64 (ex: `openssl rand -base64 32`) — criptografa a chave
    // de API da IA que cada pessoa cola no assistente. Separada da chave da
    // Pluggy. Sem ela, o assistente fica desligado (GET /assistant/connection
    // responde enabled: false) sem quebrar o resto da API.
    AI_KEYS_ENCRYPTION_KEY: optionalString.pipe(
        z
            .string()
            .refine((v) => Buffer.from(v, 'base64').length === 32, 'precisa decodificar pra exatamente 32 bytes em base64')
            .optional(),
    ),
    // E-mails com acesso ao painel de admin (métricas de produto), separados
    // por vírgula. Vazio = ninguém é admin.
    ADMIN_EMAILS: z
        .string()
        .default('')
        .transform((v) => v.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean)),
    // Web Push (notificações da semana/plano) — opcionais: sem as três chaves,
    // o push fica desligado (GET /push/public-key devolve null) sem quebrar
    // nada. Gerar um par com `npm run vapid:generate`. SUBJECT = mailto:...
    VAPID_PUBLIC_KEY: optionalString,
    VAPID_PRIVATE_KEY: optionalString,
    VAPID_SUBJECT: optionalString,
    // Segredo do job de notificações (header x-cron-secret em
    // POST /internal/notifications/run). Sem ele, a rota responde 503.
    CRON_SECRET: optionalString,
    // Liga o job de notificações dentro do processo (de hora em hora, ver
    // src/jobs/notifications-scheduler.ts). Desligado por padrão pra não
    // disparar push do dev local; em produção, NOTIFICATIONS_JOB_ENABLED=true.
    NOTIFICATIONS_JOB_ENABLED: z
        .enum(['true', 'false', ''])
        .optional()
        .transform((v) => v === 'true'),
    // Endereço público desta API (ex: https://dominio-api.onrender.com), usado
    // pra registrar o webhook da Pluggy de cada conexão. Sem ele, não registra
    // webhook nenhum: a sincronização segue só ao abrir o app.
    API_PUBLIC_URL: optionalString.pipe(z.string().url().optional()),
    // Endereço público do app (ex: https://dominio-fawn.vercel.app). O MCP manda
    // a pessoa para lá aprovar o acesso de um cliente (Claude, ChatGPT...). Sem
    // ele ou sem API_PUBLIC_URL, o servidor MCP fica desligado.
    APP_PUBLIC_URL: optionalString.pipe(z.string().url().optional()),
    // Modo demo (PRD-002, 5.9): quantos demos um mesmo IP abre por hora. Cada
    // um cria três contas fictícias. O .env.test sobe isso para os E2E não
    // esbarrarem no limite ao rodar várias vezes na mesma hora.
    DEMO_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(5),
})

export const env = envSchema.parse(process.env)
