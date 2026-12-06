import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import express from 'express'
import { AddressInfo } from 'net'
import { Server } from 'http'
import { authRateLimit, authRateLimitKey, AUTH_RATE_LIMIT_MAX, passwordConfirmRateLimit } from '../rate-limit.middleware'

describe('authRateLimitKey', () => {
    it('combines ip and normalized email', () => {
        const key = authRateLimitKey({ ip: '1.2.3.4', body: { email: '  Foo@Example.COM ' } } as any)

        expect(key).toBe('1.2.3.4:foo@example.com')
    })

    it('falls back to ip only when there is no email', () => {
        expect(authRateLimitKey({ ip: '1.2.3.4', body: {} } as any)).toBe('1.2.3.4:')
        expect(authRateLimitKey({ ip: '1.2.3.4' } as any)).toBe('1.2.3.4:')
    })
})

describe('authRateLimit', () => {
    let server: Server
    let baseUrl: string

    beforeAll(async () => {
        const app = express()
        app.use(express.json())
        app.post('/login', authRateLimit, (_req, res) => {
            res.status(401).json({ error: 'Credenciais inválidas' })
        })

        server = app.listen(0)
        await new Promise((resolve) => server.once('listening', resolve))
        baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })

    afterAll(() => {
        server.close()
    })

    const login = (email: string) =>
        fetch(`${baseUrl}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: 'wrong' }),
        })

    it('blocks the same email after the limit with 429', async () => {
        for (let i = 0; i < AUTH_RATE_LIMIT_MAX; i++) {
            const response = await login('victim@example.com')
            expect(response.status).toBe(401)
        }

        const blocked = await login('victim@example.com')

        expect(blocked.status).toBe(429)
        expect(await blocked.json()).toEqual({ error: 'Muitas tentativas. Tente novamente em alguns minutos.' })
    })

    it('does not block a different email from the same ip', async () => {
        const response = await login('someone-else@example.com')

        expect(response.status).toBe(401)
    })
})

describe('passwordConfirmRateLimit', () => {
    let server: Server
    let baseUrl: string

    beforeAll(async () => {
        const app = express()
        app.use(express.json())
        // No lugar do auth: o usuário vem do header, para simular duas sessões.
        app.use((req, _res, next) => {
            ;(req as any).userId = req.headers['x-user']
            next()
        })
        app.put('/users/me', passwordConfirmRateLimit, (req, res) => {
            if (req.body.currentPassword === 'certa') res.status(200).json({ ok: true })
            else res.status(403).json({ message: 'Senha incorreta' })
        })

        server = app.listen(0)
        await new Promise((resolve) => server.once('listening', resolve))
        baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })

    afterAll(() => {
        server.close()
    })

    const confirm = (user: string, currentPassword: string) =>
        fetch(`${baseUrl}/users/me`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'x-user': user },
            body: JSON.stringify({ email: 'novo@example.com', currentPassword }),
        })

    it('não conta as respostas que deram certo', async () => {
        for (let i = 0; i < AUTH_RATE_LIMIT_MAX + 2; i++) {
            expect((await confirm('quem-acerta', 'certa')).status).toBe(200)
        }
    })

    it('bloqueia com 429 a sessão que erra a senha além do limite', async () => {
        for (let i = 0; i < AUTH_RATE_LIMIT_MAX; i++) {
            expect((await confirm('token-roubado', 'chute')).status).toBe(403)
        }

        const blocked = await confirm('token-roubado', 'certa')

        expect(blocked.status).toBe(429)
        expect(await blocked.json()).toEqual({ error: 'Muitas tentativas. Tente novamente em alguns minutos.' })
    })

    it('não bloqueia outra pessoa', async () => {
        expect((await confirm('outra-pessoa', 'chute')).status).toBe(403)
    })
})
