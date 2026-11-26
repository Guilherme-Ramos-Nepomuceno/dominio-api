import { injectable, inject } from 'tsyringe'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IUserUseCase, UserProfileResponse, UpdateProfileDTO } from '../types/usecases/user.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'

@injectable()
export class UserService implements IUserUseCase {
    constructor(
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
    ) { }

    async getProfile(userId: string): Promise<UserProfileResponse> {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)

        return {
            id: user.id,
            email: user.email,
            name: user.name ?? null,
            createdAt: user.createdAt,
        }
    }

    async updateProfile(userId: string, data: UpdateProfileDTO): Promise<UserProfileResponse> {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)

        if (data.email && data.email !== user.email) {
            const existing = await this.userRepository.findByEmail(data.email)
            // A busca ignora maiúsculas: achar a própria conta (ex: conta antiga
            // "Fulano@x.com" normalizando pra "fulano@x.com") não é conflito.
            if (existing && existing.id !== userId) throw new AppError('E-mail já em uso', 409)
        }

        const updated = await this.userRepository.update(userId, data)
        return {
            id: updated.id,
            email: updated.email,
            name: updated.name ?? null,
            createdAt: updated.createdAt,
        }
    }

    async deleteAccount(userId: string) {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)

        await this.userRepository.delete(userId)
    }
}
