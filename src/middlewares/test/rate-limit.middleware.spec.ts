import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import express from 'express'
import { AddressInfo } from 'net'
import { Server } from 'http'
import { authRateLimit, authRateLimitKey, AUTH_RATE_LIMIT_MAX } from '../rate-limit.middleware'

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
