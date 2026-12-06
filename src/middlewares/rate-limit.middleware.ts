import { Request } from 'express'
import rateLimit from 'express-rate-limit'
import { env } from '../config/env'

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000
export const AUTH_RATE_LIMIT_MAX = 10

// A chave combina IP + e-mail: limita tentativas de senha contra uma conta sem
// travar todo mundo que divide o mesmo IP (ou o IP do proxy, se TRUST_PROXY
// não estiver configurado).
export const authRateLimitKey = (req: Request): string => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    return `${req.ip}:${email}`
}

// Exportação dos dados (PRD-002, 5.6): monta um arquivo grande, então no
// máximo 3 por hora por pessoa. Sempre depois de `auth` (a chave é quem fez login).
export const EXPORT_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000
export const EXPORT_RATE_LIMIT_MAX = 3

export const exportRateLimit = rateLimit({
    windowMs: EXPORT_RATE_LIMIT_WINDOW_MS,
    limit: EXPORT_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => `export:${(req as any).baseUserId ?? (req as any).userId}`,
    message: { error: 'Você já baixou seus dados algumas vezes agora. Tente de novo daqui a uma hora.' },
})

// Modo demo (PRD-002, 5.9): cada chamada cria três contas fictícias, então no
// máximo 5 por hora por IP (o teto global fica no DemoService).
export const DEMO_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000
export const DEMO_RATE_LIMIT_MAX = env.DEMO_RATE_LIMIT_PER_HOUR

export const demoRateLimit = rateLimit({
    windowMs: DEMO_RATE_LIMIT_WINDOW_MS,
    limit: DEMO_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Você abriu o demo várias vezes agora. Tente de novo daqui a uma hora.' },
})

export const authRateLimit = rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    limit: AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: authRateLimitKey,
    message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
})

// Assistente: cada mensagem gasta tokens da chave da pessoa e segura uma
// conexão aberta. 30 mensagens a cada 10 minutos por pessoa é folgado para
// conversar e corta loop de script. Sempre depois de `auth`.
export const ASSISTANT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
export const ASSISTANT_RATE_LIMIT_MAX = 30

export const assistantRateLimit = rateLimit({
    windowMs: ASSISTANT_RATE_LIMIT_WINDOW_MS,
    limit: ASSISTANT_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => `assistant:${(req as any).baseUserId ?? (req as any).userId}`,
    message: { error: 'Muitas mensagens seguidas. Espere alguns minutos e tente de novo.' },
})

// Conferir chave e listar modelos chama o provedor: 20 por hora por pessoa.
export const assistantKeyRateLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => `assistant-key:${(req as any).baseUserId ?? (req as any).userId}`,
    message: { error: 'Muitas tentativas com a chave. Tente de novo daqui a pouco.' },
})

// Senha pedida com a sessão aberta (trocar o e-mail, excluir a conta): quem
// tem só o token não pode ficar adivinhando a senha. Conta só as respostas com
// erro, então editar o nome não gasta tentativa. Sempre depois de `auth`.
export const passwordConfirmRateLimit = rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    limit: AUTH_RATE_LIMIT_MAX,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => `password-confirm:${(req as any).baseUserId ?? (req as any).userId}`,
    message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
})
