import crypto from 'crypto'
import { env } from './env'

// Usado só pra guardar clientId/clientSecret da Pluggy em repouso — não há
// outra credencial de terceiro reversível no projeto ainda, então essa é a
// primeira infraestrutura de criptografia do backend (senha de usuário
// continua sendo hash irreversível via bcryptjs, não isso).
const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16

const key = Buffer.from(env.PLUGGY_CREDENTIALS_ENCRYPTION_KEY, 'base64')

export function encrypt(plainText: string): string {
    const iv = crypto.randomBytes(IV_LENGTH)
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
    const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
    const authTag = cipher.getAuthTag()

    return Buffer.concat([iv, authTag, ciphertext]).toString('base64')
}

export function decrypt(payload: string): string {
    const raw = Buffer.from(payload, 'base64')
    const iv = raw.subarray(0, IV_LENGTH)
    const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH)
    const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH)

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
    decipher.setAuthTag(authTag)

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}
