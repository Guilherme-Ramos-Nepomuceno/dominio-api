import { Controller } from '../presentation/protocols'
import { Request, Response, NextFunction } from 'express'
import { ValidationException } from '../types/validation-exception'

export const expressRouteAdapter = (controller: Controller) => {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const request = {
            body: req.body || {},
            params: req.params || {},
            query: req.query || {},
            userId: (req as any).userId,
            // Quem fez login (≠ userId quando opera na conta do casal via header).
            baseUserId: (req as any).baseUserId,
            id: req.params?.id,
            // Presente só em rotas com upload (multer) — ex: import de extrato.
            file: (req as any).file,
            // Usado por poucas rotas (ex: x-cron-secret do job de notificações,
            // user-agent da inscrição push).
            headers: req.headers || {},
        }

        try {
            const httpResponse = await controller.handle(request)

            if (httpResponse.statusCode === 204) {
                res.status(204).send()
                return
            }

            if (httpResponse.statusCode >= 200 && httpResponse.statusCode <= 299) {
                res.status(httpResponse.statusCode).json(httpResponse.body)
            } else {
                res.status(httpResponse.statusCode).json({
                    error: httpResponse.body.message,
                    stack: httpResponse.body.stack || null,
                })
            }
        } catch (error) {
            if (error instanceof ValidationException) {
                res.status(error.statusCode).json({
                    error: 'ValidationException',
                    issues: error.issues,
                    code: 'VALIDATION_ERROR',
                })
                return
            }

            next(error)
        }
    }
}
