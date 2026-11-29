import { injectable, inject } from 'tsyringe'
import { AuthService } from '../services/auth.service'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { TOKENS } from '../containers/constants'
import { Middleware } from '../adapters/express-middleware.adapter'

@injectable()
export class AuthMiddleware implements Middleware {
    constructor(
        @inject(TOKENS.AuthService) private authService: AuthService,
        @inject(TOKENS.FamilyAccessService) private familyAccessService: IFamilyAccessUseCase,
        @inject(TOKENS.UserRepository) private userRepository: Pick<IUserRepository, 'findById'>,
    ) { }

    // `userId` = conta ativa (a do casal, se veio no header); `baseUserId` =
    // quem fez login de verdade. A maioria das rotas opera na conta ativa, mas
    // algumas são sempre da pessoa (conexão Pluggy, eventos de produto, admin).
    async handle(request: any): Promise<{ userId?: string; baseUserId?: string; isDemo?: boolean; error?: string }> {
        const accessToken = request.accessToken

        if (!accessToken) {
            return { error: 'Token não fornecido' }
        }

        const token = accessToken.replace('Bearer ', '')

        let baseUserId: string
        let tokenVersion: number
        try {
            ({ userId: baseUserId, tokenVersion } = this.authService.validateToken(token))
        } catch {
            return { error: 'Token inválido ou expirado' }
        }

        // Sessão revogada ("Sair de todos os aparelhos") ou conta excluída: o
        // token ainda tem assinatura válida, mas não vale mais (PRD-002, 5.7).
        const user = await this.userRepository.findById(baseUserId)
        if (!user || user.tokenVersion !== tokenVersion) {
            return { error: 'Sessão encerrada. Entre de novo.' }
        }

        // Permite operar como a conta do casal via header, sem exigir novo login
        const activeAccountId = request['x-account-id']
        // Conta demo (PRD-002, 5.9): o `noDemo` das rotas bloqueadas lê isso.
        const isDemo = user.isDemo === true
        if (!activeAccountId || activeAccountId === baseUserId) {
            return { userId: baseUserId, baseUserId, ...(isDemo ? { isDemo } : {}) }
        }

        const allowed = await this.familyAccessService.canWrite(baseUserId, activeAccountId)
        if (!allowed) {
            return { error: 'Acesso negado à conta selecionada' }
        }

        return { userId: activeAccountId, baseUserId, ...(isDemo ? { isDemo } : {}) }
    }
}
