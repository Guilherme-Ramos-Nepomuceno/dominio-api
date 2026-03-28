export interface AuthResponse {
    user: {
        id: string
        email: string
        name: string | null
    }
    token: string
}

export interface IAuthUseCase {
    register(email: string, password: string, name?: string): Promise<AuthResponse>
    login(email: string, password: string): Promise<AuthResponse>
    validateToken(token: string): { userId: string }
}
