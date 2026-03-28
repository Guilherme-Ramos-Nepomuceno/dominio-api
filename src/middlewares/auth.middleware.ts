import { injectable, inject } from 'tsyringe'
import { AuthService } from '../services/auth.service'
import { TOKENS } from '../containers/constants'
import { Middleware } from '../adapters/express-middleware.adapter'

@injectable()
export class AuthMiddleware implements Middleware {
    constructor(@inject(TOKENS.AuthService) private authService: AuthService) { }

    async handle(request: any): Promise<{ userId?: string; error?: string }> {
        const accessToken = request.accessToken

        if (!accessToken) {
            return { error: 'Token não fornecido' }
        }

        const token = accessToken.replace('Bearer ', '')

        try {
            const { userId } = this.authService.validateToken(token)
            return { userId }
        } catch {
            return { error: 'Token inválido ou expirado' }
        }
    }
}
