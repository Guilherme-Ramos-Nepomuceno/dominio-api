export interface UserProfileResponse {
    id: string
    email: string
    name: string | null
    createdAt: Date
    termsVersion: string | null
    isDemo: boolean
    // Quando pediu o aviso da conexão direta com o banco (null = não pediu).
    bankDirectInterestAt: Date | null
}

export interface UpdateProfileDTO {
    name?: string
    email?: string
    // Senha atual: obrigatória quando o e-mail muda.
    currentPassword?: string
}

export interface IUserUseCase {
    getProfile(userId: string): Promise<UserProfileResponse>
    updateProfile(userId: string, data: UpdateProfileDTO): Promise<Partial<UserProfileResponse>>
    deleteAccount(userId: string, password: string): Promise<void>
    // Aceite dos termos vigentes (PRD-002, 5.3). Versão diferente da atual = 409.
    acceptTerms(userId: string, version: string): Promise<UserProfileResponse>
    // "Me avise quando chegar" (PRD-002, 5.10). Idempotente: guarda a 1ª data.
    registerBankDirectInterest(userId: string): Promise<UserProfileResponse>
}
