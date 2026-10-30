import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Middleware, MiddlewareResult } from '../adapters/express-middleware.adapter'
import { IAdminUseCase } from '../types/usecases/admin.usecase'

// Só libera usuário autenticado cujo e-mail está em ADMIN_EMAILS — sempre o
// usuário que fez login (baseUserId), nunca a conta do casal do header. Vem
// depois do AuthMiddleware na rota.
@injectable()
export class AdminMiddleware implements Middleware {
    constructor(@inject(TOKENS.AdminService) private adminService: IAdminUseCase) { }

    async handle(request: any): Promise<MiddlewareResult> {
        const userId = request.baseUserId ?? request.userId
        if (!userId) return { error: 'Não autenticado', statusCode: 401 }

        const isAdmin = await this.adminService.isAdmin(userId)
        if (!isAdmin) return { error: 'Acesso restrito a administradores', statusCode: 403 }

        return {}
    }
}
