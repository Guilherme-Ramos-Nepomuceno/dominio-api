import { describe, it, expect } from 'vitest'
import { envSchema } from '../env'

const validEnv = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/dominio?schema=public',
    JWT_SECRET: 'a'.repeat(32),
    PLUGGY_CREDENTIALS_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
}

describe('envSchema', () => {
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
