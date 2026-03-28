import { Request, Response, NextFunction } from 'express'
import { ZodSchema } from 'zod'
import { ValidationException } from '../types/validation-exception'

export const validate = (schema: ZodSchema) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
        const result = schema.safeParse(req.body)

        if (!result.success) {
            throw new ValidationException(result.error.issues)
        }

        req.body = result.data
        next()
    }
}
