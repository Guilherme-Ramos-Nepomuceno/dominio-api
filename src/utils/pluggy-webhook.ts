import crypto from 'crypto'

// A Pluggy não assina as chamadas de webhook — a doc recomenda cadastrar um
// segredo num header e recusar (401) quem não mandar. Esse header vai em
// cada webhook que registramos, com um segredo diferente por conexão.
export const PLUGGY_WEBHOOK_SECRET_HEADER = 'x-dominio-webhook-secret'

export function generateWebhookSecret(): string {
    return crypto.randomBytes(32).toString('base64url')
}

export function hashWebhookSecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex')
}

export function webhookSecretMatches(provided: unknown, storedHash: string | null | undefined): boolean {
    if (typeof provided !== 'string' || !provided || !storedHash) return false
    const a = Buffer.from(hashWebhookSecret(provided), 'hex')
    const b = Buffer.from(storedHash, 'hex')
    return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function pluggyWebhookUrl(apiPublicUrl: string, connectionId: string): string {
    return `${apiPublicUrl.replace(/\/+$/, '')}/webhooks/pluggy/${connectionId}`
}
