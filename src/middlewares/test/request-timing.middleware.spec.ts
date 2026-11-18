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

    it('ignora as rotas de health check', () => {
        const log = vi.fn()
        const next = vi.fn()
        const res = makeRes()

        requestTiming(log)({ method: 'GET', path: '/health/db' } as any, res, next)
        res.emit('finish')

        expect(next).toHaveBeenCalled()
        expect(log).not.toHaveBeenCalled()
    })
})
