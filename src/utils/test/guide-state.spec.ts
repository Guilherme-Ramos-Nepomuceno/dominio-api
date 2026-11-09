import { describe, expect, it } from 'vitest'
import { applyGuidePatch, normalizeGuideState } from '../guide-state'

const now = new Date('2026-11-09T12:00:00Z')

describe('guide-state', () => {
    it('normaliza o que vem do banco e ignora lixo', () => {
        expect(normalizeGuideState(null)).toEqual({})
        expect(normalizeGuideState([1, 2])).toEqual({})
        expect(normalizeGuideState({ plan: { acked: ['a', 3], done: true }, bad: 'x' })).toEqual({
            plan: { acked: ['a'], done: true, skipped: false, updatedAt: new Date(0).toISOString() },
        })
    })

    it('acumula os passos marcados sem repetir e mantém os outros roteiros', () => {
        let state = applyGuidePatch({}, { tour: 'plan', ack: ['budget'] }, now)
        state = applyGuidePatch(state, { tour: 'plan', ack: ['budget', 'groups'] }, now)
        state = applyGuidePatch(state, { tour: 'home', skipped: true }, now)
        expect(state.plan).toEqual({ acked: ['budget', 'groups'], done: false, skipped: false, updatedAt: now.toISOString() })
        expect(state.home.skipped).toBe(true)
    })

    it('terminar e recomeçar', () => {
        const done = applyGuidePatch({ plan: { acked: ['budget'], done: false, skipped: false, updatedAt: '' } }, { tour: 'plan', done: true }, now)
        expect(done.plan.done).toBe(true)
        expect(done.plan.acked).toEqual(['budget'])
        const reset = applyGuidePatch(done, { tour: 'plan', reset: true }, now)
        expect(reset.plan).toEqual({ acked: [], done: false, skipped: false, updatedAt: now.toISOString() })
    })
})
