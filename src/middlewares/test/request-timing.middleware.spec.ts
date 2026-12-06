import { describe, it, expect, vi } from 'vitest'
import { EventEmitter } from 'events'
import { requestTiming } from '../request-timing.middleware'

function makeRes(statusCode = 200) {
    const res = new EventEmitter() as any
    res.statusCode = statusCode
    return res
}

describe('requestTiming', () => {
    it('loga método, caminho sem query string, status e duração ao terminar', () => {
        const log = vi.fn()
        const next = vi.fn()
        const res = makeRes(201)

        requestTiming(log)({ method: 'GET', path: '/cards' } as any, res, next)
        expect(next).toHaveBeenCalled()
        expect(log).not.toHaveBeenCalled()

        res.emit('finish')
        expect(log).toHaveBeenCalledTimes(1)
        expect(log.mock.calls[0][0]).toMatch(/^\[req\] GET \/cards 201 \d+ms$/)
    })

    it('loga o padrão da rota, sem o token do convite nem ids', () => {
        const log = vi.fn()
        const res = makeRes(409)
        const req: any = { method: 'POST', path: '/family/invites/segredo-do-convite/accept', baseUrl: '' }

        requestTiming(log)(req, res, vi.fn())
        req.route = { path: '/family/invites/:token/accept' }
        res.emit('finish')

        expect(log.mock.calls[0][0]).toMatch(/^\[req\] POST \/family\/invites\/:token\/accept 409 \d+ms$/)
        expect(log.mock.calls[0][0]).not.toContain('segredo-do-convite')
    })

    it('ignora as rotas de health check', () => {
        const log = vi.fn()
        const next = vi.fn()
        const res = makeRes()

        requestTiming(log)({ method: 'GET', path: '/health' } as any, res, next)
        res.emit('finish')

        expect(next).toHaveBeenCalled()
        expect(log).not.toHaveBeenCalled()
    })
})
