import { Request } from 'express'
import rateLimit from 'express-rate-limit'

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000
export const AUTH_RATE_LIMIT_MAX = 10

// A chave combina IP + e-mail: limita tentativas de senha contra uma conta sem
// travar todo mundo que divide o mesmo IP (ou o IP do proxy, se TRUST_PROXY
// não estiver configurado).
export const authRateLimitKey = (req: Request): string => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    return `${req.ip}:${email}`
}

export const authRateLimit = rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    limit: AUTH_RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: authRateLimitKey,
    message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
})
