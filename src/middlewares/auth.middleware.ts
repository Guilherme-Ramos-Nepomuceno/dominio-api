import { injectable, inject } from 'tsyringe'
import { AuthService } from '../services/auth.service'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { TOKENS } from '../containers/constants'
import { Middleware } from '../adapters/express-middleware.adapter'

@injectable()
export class AuthMiddleware implements Middleware {
    constructor(
        @inject(TOKENS.AuthService) private authService: AuthService,
        @inject(TOKENS.FamilyAccessService) private familyAccessService: IFamilyAccessUseCase
    ) { }

    async handle(request: any): Promise<{ userId?: string; error?: string }> {
        const accessToken = request.accessToken

        if (!accessToken) {
            return { error: 'Token não fornecido' }
        }

        const token = accessToken.replace('Bearer ', '')

        let baseUserId: string
        try {
            baseUserId = this.authService.validateToken(token).userId
        } catch {
            return { error: 'Token inválido ou expirado' }
        }

        // Permite operar como a conta do casal via header, sem exigir novo login
        const activeAccountId = request['x-account-id']
        if (!activeAccountId || activeAccountId === baseUserId) {
            return { userId: baseUserId }
        }

        const allowed = await this.familyAccessService.canWrite(baseUserId, activeAccountId)
        if (!allowed) {
            return { error: 'Acesso negado à conta selecionada' }
        }

        return { userId: activeAccountId }
    }
}
