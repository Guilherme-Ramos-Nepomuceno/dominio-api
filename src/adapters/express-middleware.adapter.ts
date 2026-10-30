import { Request, Response, NextFunction } from 'express'

export interface Middleware {
    handle(request: any): Promise<{ userId?: string; baseUserId?: string; error?: string }>
}

export const expressMiddlewareAdapter = (middleware: Middleware) => {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const request = {
            accessToken: req.headers?.authorization,
            ...(req.headers || {}),
        }

        const result = await middleware.handle(request)

        if (result.error) {
            res.status(401).json({ error: result.error })
            return
        }

        if (result.userId) {
            ; (req as any).userId = result.userId
        }

        if (result.baseUserId) {
            ; (req as any).baseUserId = result.baseUserId
        }

        next()
    }
}
