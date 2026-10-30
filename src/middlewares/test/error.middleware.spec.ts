import { describe, it, expect, vi } from 'vitest'
import { MulterError } from 'multer'
import { errorMiddleware } from '../error.middleware'
import { AppError } from '../../errors/AppError'

const makeRes = () => {
    const res: any = {}
    res.status = vi.fn().mockReturnValue(res)
    res.json = vi.fn().mockReturnValue(res)
    return res
}

describe('errorMiddleware', () => {
    it('responds 413 when the uploaded file is too large', () => {
        const res = makeRes()

        errorMiddleware(new MulterError('LIMIT_FILE_SIZE', 'file'), {} as any, res, vi.fn())

        expect(res.status).toHaveBeenCalledWith(413)
        expect(res.json).toHaveBeenCalledWith({ error: 'Arquivo maior que o permitido (5 MB)', code: 'LIMIT_FILE_SIZE' })
    })

    it.each(['LIMIT_FILE_COUNT', 'LIMIT_FIELD_COUNT', 'LIMIT_UNEXPECTED_FILE'] as const)(
        'responds 400 for multer error %s',
        (code) => {
            const res = makeRes()

            errorMiddleware(new MulterError(code), {} as any, res, vi.fn())

            expect(res.status).toHaveBeenCalledWith(400)
            expect(res.json).toHaveBeenCalledWith({ error: 'Upload inválido', code })
        },
    )

    it('keeps the AppError status and message', () => {
        const res = makeRes()

        errorMiddleware(new AppError('Não encontrado', 404), {} as any, res, vi.fn())

        expect(res.status).toHaveBeenCalledWith(404)
        expect(res.json).toHaveBeenCalledWith({ error: 'Não encontrado' })
    })

    it('responds 500 for unexpected errors', () => {
        const res = makeRes()
        vi.spyOn(console, 'error').mockImplementationOnce(() => {})

        errorMiddleware(new Error('boom'), {} as any, res, vi.fn())

        expect(res.status).toHaveBeenCalledWith(500)
        expect(res.json).toHaveBeenCalledWith({ error: 'Erro interno do servidor' })
    })
})
