export interface UserProfileResponse {
    id: string
    email: string
    name: string | null
    createdAt: Date
}

export interface UpdateProfileDTO {
    name?: string
    email?: string
}

export interface IUserUseCase {
    getProfile(userId: string): Promise<UserProfileResponse>
    updateProfile(userId: string, data: UpdateProfileDTO): Promise<Partial<UserProfileResponse>>
    deleteAccount(userId: string, password: string): Promise<void>
}
