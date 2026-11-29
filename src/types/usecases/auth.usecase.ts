export interface AuthResponse {
    user: {
        id: string
        email: string
        name: string | null
        // Versão dos termos que a pessoa aceitou (nula = precisa aceitar).
        termsVersion: string | null
        // Conta do modo demo (PRD-002, 5.9): o front mostra a faixa e esconde
        // o que fica bloqueado.
        isDemo: boolean
    }
    token: string
}

export type SessionUser = { id: string; email: string; name: string | null; termsVersion: string | null; tokenVersion: number; isDemo: boolean }

export interface IAuthUseCase {
    register(email: string, password: string, name?: string): Promise<AuthResponse>
    login(email: string, password: string): Promise<AuthResponse>
    // `tokenVersion` vem do JWT (`tv`); token antigo, sem `tv`, vale como 0.
    validateToken(token: string): { userId: string; tokenVersion: number }
    // "Sair de todos os aparelhos": todo token já emitido para de valer.
    revokeSessions(userId: string): Promise<void>
    // Sessão para uma conta já existente; `expiresIn` sobrescreve a validade
    // padrão (o demo usa 24 h).
    issueSession(user: SessionUser, expiresIn?: string): AuthResponse
}
