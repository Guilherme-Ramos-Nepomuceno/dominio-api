export interface UserProfileResponse {
    id: string
    email: string
    name: string | null
    createdAt: Date
    termsVersion: string | null
    isDemo: boolean
}

export interface UpdateProfileDTO {
    name?: string
    email?: string
}

export interface IUserUseCase {
    getProfile(userId: string): Promise<UserProfileResponse>
    updateProfile(userId: string, data: UpdateProfileDTO): Promise<Partial<UserProfileResponse>>
    deleteAccount(userId: string, password: string): Promise<void>
    // Aceite dos termos vigentes (PRD-002, 5.3). Versão diferente da atual = 409.
    acceptTerms(userId: string, version: string): Promise<UserProfileResponse>
}
