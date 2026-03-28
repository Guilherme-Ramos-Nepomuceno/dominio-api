import { Request, Response, NextFunction } from 'express'
import { AppError } from '../errors/AppError'
import { ValidationException } from '../types/validation-exception'

export const errorMiddleware = (
    error: Error,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void => {
    if (error instanceof ValidationException) {
        res.status(error.statusCode).json({
            error: 'ValidationException',
            issues: error.issues,
            code: error.code,
        })
        return
    }

    if (error instanceof AppError) {
        res.status(error.statusCode).json({
            error: error.message,
        })
        return
    }

    console.error('[ERROR]', error)

    res.status(500).json({
        error: 'Erro interno do servidor',
    })
}
