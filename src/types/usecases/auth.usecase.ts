export interface AuthResponse {
    user: {
        id: string
        email: string
        name: string | null
        // Versão dos termos que a pessoa aceitou (nula = precisa aceitar).
        termsVersion: string | null
    }
    token: string
}

export interface IAuthUseCase {
    register(email: string, password: string, name?: string): Promise<AuthResponse>
    login(email: string, password: string): Promise<AuthResponse>
    // `tokenVersion` vem do JWT (`tv`); token antigo, sem `tv`, vale como 0.
    validateToken(token: string): { userId: string; tokenVersion: number }
    // "Sair de todos os aparelhos": todo token já emitido para de valer.
    revokeSessions(userId: string): Promise<void>
}
