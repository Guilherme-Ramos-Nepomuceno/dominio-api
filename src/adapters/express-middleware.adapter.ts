import { Request, Response, NextFunction } from 'express'

export interface MiddlewareResult {
    userId?: string
    baseUserId?: string
    // Conta do modo demo (ver AuthMiddleware e noDemo).
    isDemo?: boolean
    error?: string
    // Status da resposta de erro — 401 quando ausente (falha de autenticação).
    statusCode?: number
}

export interface Middleware {
    handle(request: any): Promise<MiddlewareResult>
}

export const expressMiddlewareAdapter = (middleware: Middleware) => {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const request = {
            accessToken: req.headers?.authorization,
            ...(req.headers || {}),
            // Já resolvidos por um middleware anterior (ex: auth antes do admin)
            // — depois do spread dos headers pra um header não sobrescrever.
            userId: (req as any).userId,
            baseUserId: (req as any).baseUserId,
        }

        // O Express 4 não captura promise rejeitada: sem o next(error), uma
        // falha do banco dentro do auth derrubava o processo inteiro.
        let result: MiddlewareResult
        try {
            result = await middleware.handle(request)
        } catch (error) {
            next(error)
            return
        }

        if (result.error) {
            res.status(result.statusCode ?? 401).json({ error: result.error })
            return
        }

        if (result.userId) {
            ; (req as any).userId = result.userId
        }

        if (result.baseUserId) {
            ; (req as any).baseUserId = result.baseUserId
        }

        if (result.isDemo) {
            ; (req as any).isDemo = true
        }

        next()
    }
}
