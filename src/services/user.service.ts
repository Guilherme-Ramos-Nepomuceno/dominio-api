import { injectable, inject } from 'tsyringe'
import bcrypt from 'bcryptjs'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IUserUseCase, UserProfileResponse, UpdateProfileDTO } from '../types/usecases/user.usecase'
import { IPluggyUseCase } from '../types/usecases/pluggy.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { TERMS_VERSION } from '../config/terms'

@injectable()
export class UserService implements IUserUseCase {
    constructor(
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.PluggyService)
        private pluggyService: Pick<IPluggyUseCase, 'releaseAtPluggy'>,
    ) { }

    async getProfile(userId: string): Promise<UserProfileResponse> {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)

        return {
            id: user.id,
            email: user.email,
            name: user.name ?? null,
            createdAt: user.createdAt,
            termsVersion: user.termsVersion ?? null,
            isDemo: user.isDemo,
            bankDirectInterestAt: user.bankDirectInterestAt ?? null,
        }
    }

    async updateProfile(userId: string, data: UpdateProfileDTO): Promise<UserProfileResponse> {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)

        const { currentPassword, ...changes } = data
        if (changes.email && changes.email !== user.email) {
            // O e-mail é o login e decide quem é admin (ADMIN_EMAILS): com a
            // sessão de outra pessoa nas mãos, trocá-lo tomaria a conta. Por
            // isso pede a senha, como a exclusão da conta.
            if (!currentPassword) throw new AppError('Confirme sua senha para trocar o e-mail', 400)
            // 403, não 401: o front trata 401 como sessão vencida e manda para o login.
            const passwordOk = await bcrypt.compare(currentPassword, user.passwordHash)
            if (!passwordOk) throw new AppError('Senha incorreta', 403)

            const existing = await this.userRepository.findByEmail(changes.email)
            // A busca ignora maiúsculas: achar a própria conta (ex: conta antiga
            // "Fulano@x.com" normalizando pra "fulano@x.com") não é conflito.
            if (existing && existing.id !== userId) throw new AppError('E-mail já em uso', 409)
        }

        const updated = await this.userRepository.update(userId, changes)
        return {
            id: updated.id,
            email: updated.email,
            name: updated.name ?? null,
            createdAt: updated.createdAt,
            termsVersion: updated.termsVersion ?? null,
            isDemo: updated.isDemo,
            bankDirectInterestAt: updated.bankDirectInterestAt ?? null,
        }
    }

    async acceptTerms(userId: string, version: string): Promise<UserProfileResponse> {
        // Texto aceito diferente do vigente (front desatualizado): pede para recarregar.
        if (version !== TERMS_VERSION) throw new AppError('Os termos foram atualizados. Recarregue a página para ler a versão nova.', 409)
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)

        const updated = await this.userRepository.update(userId, { termsVersion: TERMS_VERSION, termsAcceptedAt: new Date() })
        return {
            id: updated.id,
            email: updated.email,
            name: updated.name ?? null,
            createdAt: updated.createdAt,
            termsVersion: updated.termsVersion ?? null,
            isDemo: updated.isDemo,
            bankDirectInterestAt: updated.bankDirectInterestAt ?? null,
        }
    }

    async registerBankDirectInterest(userId: string): Promise<UserProfileResponse> {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)
        if (user.bankDirectInterestAt) return this.getProfile(userId)

        await this.userRepository.update(userId, { bankDirectInterestAt: new Date() })
        return this.getProfile(userId)
    }

    // `userId` é sempre quem fez login (baseUserId), nunca a conta ativa: a
    // conta do casal não é excluída por um membro só. Ela some sozinha quando
    // o último membro sai (ver leaveFamilyInTx).
    async deleteAccount(userId: string, password: string) {
        const user = await this.userRepository.findById(userId)
        if (!user) throw new AppError('Usuário não encontrado', 404)
        if (user.accountType === 'COUPLE') throw new AppError('A conta do casal não pode ser excluída diretamente', 403)

        // 403, não 401: o front trata 401 como sessão vencida e manda para o login.
        const passwordOk = await bcrypt.compare(password, user.passwordHash)
        if (!passwordOk) throw new AppError('Senha incorreta', 403)

        await this.pluggyService.releaseAtPluggy(userId)
        await this.userRepository.deleteAccount(userId)
    }
}
