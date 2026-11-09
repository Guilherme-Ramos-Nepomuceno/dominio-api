import { describe, expect, it } from 'vitest'
import { activityStatus, buildFunnel, firstName, funnelStage, guideInsights, maskEmail } from '../admin-insights'

const now = new Date('2026-11-09T15:00:00Z')
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000)

describe('activityStatus', () => {
    it('ativa até 7 dias, esfriando até 21, depois parou; sem evento, nunca', () => {
        expect(activityStatus(daysAgo(2), now)).toBe('ACTIVE')
        expect(activityStatus(daysAgo(7), now)).toBe('ACTIVE')
        expect(activityStatus(daysAgo(10), now)).toBe('COOLING')
        expect(activityStatus(daysAgo(30), now)).toBe('STOPPED')
        expect(activityStatus(null, now)).toBe('NEVER')
    })
})

describe('funil', () => {
    const base = { openedApp: false, hasTransaction: false, planConfirmed: false, weeksActive: 0 }

    it('a etapa é a última cumprida em sequência', () => {
        expect(funnelStage(base)).toBe(0)
        expect(funnelStage({ ...base, openedApp: true, hasTransaction: true })).toBe(2)
        // Confirmou o plano sem registrar gasto: parou no registro.
        expect(funnelStage({ ...base, openedApp: true, planConfirmed: true, weeksActive: 5 })).toBe(1)
        expect(funnelStage({ openedApp: true, hasTransaction: true, planConfirmed: true, weeksActive: 4 })).toBe(5)
    })

    it('conta quem chegou em cada etapa e quem parou nela', () => {
        const funnel = buildFunnel([
            base,
            { ...base, openedApp: true },
            { ...base, openedApp: true, hasTransaction: true },
            { openedApp: true, hasTransaction: true, planConfirmed: true, weeksActive: 2 },
        ])
        expect(funnel.map((s) => [s.key, s.count, s.stoppedHere])).toEqual([
            ['SIGNED_UP', 4, 1],
            ['OPENED', 3, 1],
            ['FIRST_TRANSACTION', 2, 1],
            ['PLAN_CONFIRMED', 1, 0],
            ['RETURNED', 1, 1],
            ['HABIT', 0, 0],
        ])
    })
})

describe('guideInsights', () => {
    const ev = (userId: string, name: string, step: string | null, minute: number, tour = 'plan') => ({
        userId,
        name,
        tour,
        step,
        createdAt: new Date(now.getTime() + minute * 60000),
    })

    it('separa quem terminou, pulou (e onde) e quem ficou no meio (e em qual passo)', () => {
        const [plan] = guideInsights([
            ev('a', 'guide_step_shown', 'budget', 1),
            ev('a', 'guide_step_shown', 'group-ESSENTIALS', 2),
            ev('a', 'guide_finished', null, 3),
            ev('b', 'guide_step_shown', 'budget', 1),
            ev('b', 'guide_step_shown', 'group-ESSENTIALS', 2),
            ev('c', 'guide_step_shown', 'budget', 1),
            ev('c', 'guide_skipped', 'budget', 2),
            ev('d', 'guide_step_shown', 'group-ESSENTIALS', 5),
            ev('d', 'guide_step_shown', 'budget', 1),
        ])
        expect(plan).toEqual({
            tour: 'plan',
            started: 4,
            finished: 1,
            skipped: 1,
            inProgress: 2,
            stoppedAt: [{ step: 'group-ESSENTIALS', count: 2 }],
            skippedAt: [{ step: 'budget', count: 1 }],
        })
    })
})

describe('identificação discreta', () => {
    it('mascara o e-mail e usa o primeiro nome', () => {
        expect(maskEmail('guilherme@gmail.com')).toBe('gu•••@gmail.com')
        expect(maskEmail('a@b.com')).toBe('a•••@b.com')
        expect(firstName('Guilherme Ramos', 'x@y.com')).toBe('Guilherme')
        expect(firstName(null, 'maria@y.com')).toBe('maria')
    })
})
