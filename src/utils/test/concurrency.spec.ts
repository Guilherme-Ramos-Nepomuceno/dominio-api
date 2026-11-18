import { describe, it, expect } from 'vitest'
import { mapWithConcurrency } from '../concurrency'

describe('mapWithConcurrency', () => {
    it('mantém a ordem de entrada e nunca passa do limite ao mesmo tempo', async () => {
        let running = 0
        let peak = 0
        const delays = [30, 5, 20, 1, 10]

        const result = await mapWithConcurrency(delays, 2, async (ms, index) => {
            running++
            peak = Math.max(peak, running)
            await new Promise((resolve) => setTimeout(resolve, ms))
            running--
            return index
        })

        expect(result).toEqual([0, 1, 2, 3, 4])
        expect(peak).toBe(2)
    })

    it('lista vazia não chama nada', async () => {
        let calls = 0
        expect(await mapWithConcurrency([], 3, async () => calls++)).toEqual([])
        expect(calls).toBe(0)
    })
})
