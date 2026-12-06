import { describe, it, expect, vi } from 'vitest'
import { expressMiddlewareAdapter, Middleware } from '../express-middleware.adapter'

function makeRes() {
    const res: any = {}
    res.status = vi.fn().mockReturnValue(res)
    res.json = vi.fn().mockReturnValue(res)
    return res
}

describe('expressMiddlewareAdapter', () => {
    it('passa o erro para o next quando o middleware falha, em vez de deixar a promise rejeitada derrubar o processo', async () => {
        const falha = new Error('Timed out fetching a new connection from the connection pool')
        const middleware: Middleware = { handle: vi.fn().mockRejectedValue(falha) }
        const req: any = { headers: { authorization: 'Bearer x' } }
        const res = makeRes()
        const next = vi.fn()

        await expect(expressMiddlewareAdapter(middleware)(req, res, next)).resolves.toBeUndefined()

        expect(next).toHaveBeenCalledWith(falha)
        expect(res.status).not.toHaveBeenCalled()
        expect(req.userId).toBeUndefined()
    })

    it('responde o erro de autenticação sem chamar o next', async () => {
        const middleware: Middleware = { handle: vi.fn().mockResolvedValue({ error: 'Token inválido' }) }
        const res = makeRes()
        const next = vi.fn()

        await expressMiddlewareAdapter(middleware)({ headers: {} } as any, res, next)

        expect(res.status).toHaveBeenCalledWith(401)
        expect(res.json).toHaveBeenCalledWith({ error: 'Token inválido' })
        expect(next).not.toHaveBeenCalled()
    })

    it('segue com o usuário resolvido quando o middleware aceita', async () => {
        const middleware: Middleware = { handle: vi.fn().mockResolvedValue({ userId: 'u1', baseUserId: 'u1' }) }
        const req: any = { headers: {} }
        const next = vi.fn()

        await expressMiddlewareAdapter(middleware)(req, makeRes(), next)

        expect(req.userId).toBe('u1')
        expect(next).toHaveBeenCalledWith()
    })
})
