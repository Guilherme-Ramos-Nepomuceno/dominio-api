import { Request, Response, NextFunction } from 'express'
import { MulterError } from 'multer'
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

    // Upload fora dos limites do multer (arquivo grande, arquivos/campos demais):
    // erro do cliente, não 500.
    if (error instanceof MulterError) {
        res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
            error: error.code === 'LIMIT_FILE_SIZE' ? 'Arquivo maior que o permitido (5 MB)' : 'Upload inválido',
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
