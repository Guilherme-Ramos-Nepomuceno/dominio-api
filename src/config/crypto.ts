import crypto from 'crypto'
import { env } from './env'

// Credenciais de terceiros reversíveis em repouso (clientId/clientSecret da
// Pluggy, chave de API da IA do assistente). Cada uso tem a sua chave: vazar
// ou trocar uma não afeta a outra. Senha de usuário continua sendo hash
// irreversível via bcryptjs, não isso.
const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16

const pluggyKey = Buffer.from(env.PLUGGY_CREDENTIALS_ENCRYPTION_KEY, 'base64')

export function encryptWithKey(key: Buffer, plainText: string): string {
    const iv = crypto.randomBytes(IV_LENGTH)
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
    const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
    const authTag = cipher.getAuthTag()

    return Buffer.concat([iv, authTag, ciphertext]).toString('base64')
}

export function decryptWithKey(key: Buffer, payload: string): string {
    const raw = Buffer.from(payload, 'base64')
    const iv = raw.subarray(0, IV_LENGTH)
    const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH)
    const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH)

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
    decipher.setAuthTag(authTag)

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

// Pluggy (nomes mantidos: usados em vários pontos do PluggyService).
export function encrypt(plainText: string): string {
    return encryptWithKey(pluggyKey, plainText)
}

export function decrypt(payload: string): string {
    return decryptWithKey(pluggyKey, payload)
}

// Assistente: sem AI_KEYS_ENCRYPTION_KEY o assistente fica desligado (null).
export function getAiKeysEncryptionKey(): Buffer | null {
    return env.AI_KEYS_ENCRYPTION_KEY ? Buffer.from(env.AI_KEYS_ENCRYPTION_KEY, 'base64') : null
}
