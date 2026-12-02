import { createHash, randomBytes } from 'crypto'

// Tokens do MCP: aleatórios, com prefixo para reconhecer de onde vieram
// (e para ferramentas de varredura de segredo acharem um vazado). No banco,
// só o SHA-256.

export const SCOPE_READ = 'dominio:read'
export const SCOPE_WRITE = 'dominio:write'
export const SUPPORTED_SCOPES = [SCOPE_READ, SCOPE_WRITE]

export const ACCESS_TOKEN_TTL_S = 60 * 60
// Token pessoal (Claude Code, Cursor...): vence sozinho, como boa prática.
export const PERSONAL_TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000
export const REFRESH_TOKEN_TTL_S = 90 * 24 * 60 * 60
export const AUTH_REQUEST_TTL_MS = 10 * 60 * 1000
export const AUTH_CODE_TTL_MS = 5 * 60 * 1000

export type TokenPrefix = 'dmn_pat' | 'dmn_at' | 'dmn_rt' | 'dmn_code'

export function newToken(prefix: TokenPrefix): string {
    return `${prefix}_${randomBytes(32).toString('base64url')}`
}

export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex')
}

// Escrita sempre vem junto com leitura.
export function normalizeScopes(requested: string[] | undefined, allowWrite: boolean): string[] {
    const wanted = new Set((requested ?? []).filter((s) => SUPPORTED_SCOPES.includes(s)))
    const scopes = [SCOPE_READ]
    if (allowWrite && (wanted.size === 0 || wanted.has(SCOPE_WRITE))) scopes.push(SCOPE_WRITE)
    return scopes
}
