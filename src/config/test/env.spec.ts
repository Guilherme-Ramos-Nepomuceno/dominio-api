import { describe, it, expect } from 'vitest'
import { envSchema } from '../env'

const validEnv = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/dominio?schema=public',
    JWT_SECRET: 'a'.repeat(32),
    PLUGGY_CREDENTIALS_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
}

describe('envSchema', () => {
    describe('JWT_SECRET', () => {
        it('accepts a secret with 32 characters', () => {
            expect(() => envSchema.parse(validEnv)).not.toThrow()
        })

        it('rejects a secret shorter than 32 characters', () => {
            expect(() => envSchema.parse({ ...validEnv, JWT_SECRET: 'a'.repeat(31) })).toThrow(
                'JWT_SECRET precisa ter pelo menos 32 caracteres',
            )
        })
    })

    describe('API_PUBLIC_URL', () => {
        it('ausente ou vazia fica undefined (webhook da Pluggy desligado)', () => {
            expect(envSchema.parse(validEnv).API_PUBLIC_URL).toBeUndefined()
            expect(envSchema.parse({ ...validEnv, API_PUBLIC_URL: '  ' }).API_PUBLIC_URL).toBeUndefined()
        })

        it('aceita URL e recusa texto que não é URL', () => {
            expect(envSchema.parse({ ...validEnv, API_PUBLIC_URL: 'https://api.dominio.app' }).API_PUBLIC_URL).toBe('https://api.dominio.app')
            expect(() => envSchema.parse({ ...validEnv, API_PUBLIC_URL: 'dominio-api' })).toThrow()
        })
    })

    describe('NOTIFICATIONS_JOB_ENABLED', () => {
        it('desligado quando ausente, vazio ou "false"', () => {
            expect(envSchema.parse(validEnv).NOTIFICATIONS_JOB_ENABLED).toBe(false)
            expect(envSchema.parse({ ...validEnv, NOTIFICATIONS_JOB_ENABLED: '' }).NOTIFICATIONS_JOB_ENABLED).toBe(false)
            expect(envSchema.parse({ ...validEnv, NOTIFICATIONS_JOB_ENABLED: 'false' }).NOTIFICATIONS_JOB_ENABLED).toBe(false)
        })

        it('ligado só com "true"; valor estranho falha no boot em vez de ficar ambíguo', () => {
            expect(envSchema.parse({ ...validEnv, NOTIFICATIONS_JOB_ENABLED: 'true' }).NOTIFICATIONS_JOB_ENABLED).toBe(true)
            expect(() => envSchema.parse({ ...validEnv, NOTIFICATIONS_JOB_ENABLED: 'sim' })).toThrow()
        })
    })

    describe('ADMIN_EMAILS', () => {
        it('defaults to an empty list', () => {
            expect(envSchema.parse(validEnv).ADMIN_EMAILS).toEqual([])
        })

        it('splits, trims and lowercases the list', () => {
            const env = envSchema.parse({ ...validEnv, ADMIN_EMAILS: ' Admin@Dominio.com , ,outro@x.com ' })

            expect(env.ADMIN_EMAILS).toEqual(['admin@dominio.com', 'outro@x.com'])
        })
    })

    describe('CORS_ORIGINS', () => {
        it('defaults to the published front-end and localhost', () => {
            const env = envSchema.parse(validEnv)

            expect(env.CORS_ORIGINS).toEqual([
                'https://dominio-fawn.vercel.app',
                'http://localhost:3001',
                'http://localhost:3000',
            ])
        })

        it('splits a comma separated list and ignores blanks', () => {
            const env = envSchema.parse({ ...validEnv, CORS_ORIGINS: ' https://a.com , ,https://b.com ' })

            expect(env.CORS_ORIGINS).toEqual(['https://a.com', 'https://b.com'])
        })
    })

    describe('TRUST_PROXY', () => {
        it('defaults to 0 (no proxy)', () => {
            expect(envSchema.parse(validEnv).TRUST_PROXY).toBe(0)
        })

        it('accepts the number of proxy hops', () => {
            expect(envSchema.parse({ ...validEnv, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1)
        })

        it('rejects negative values', () => {
            expect(() => envSchema.parse({ ...validEnv, TRUST_PROXY: '-1' })).toThrow()
        })
    })
})
