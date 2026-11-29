import { describe, expect, it, vi } from 'vitest'
import { DEMO_BLOCKED_MESSAGE, noDemo } from '../no-demo.middleware'

function res() {
    const r: any = {}
    r.status = vi.fn().mockReturnValue(r)
    r.json = vi.fn().mockReturnValue(r)
    return r
}

describe('noDemo', () => {
    it('bloqueia conta demo com 403', () => {
        const response = res()
        const next = vi.fn()

        noDemo({ isDemo: true } as any, response, next)

        expect(response.status).toHaveBeenCalledWith(403)
        expect(response.json).toHaveBeenCalledWith({ error: DEMO_BLOCKED_MESSAGE })
        expect(next).not.toHaveBeenCalled()
    })

    it('deixa passar conta real', () => {
        const next = vi.fn()

        noDemo({} as any, res(), next)

        expect(next).toHaveBeenCalled()
    })
})
