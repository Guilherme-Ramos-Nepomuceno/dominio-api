import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { GetPushPublicKeyController, SubscribePushController, UnsubscribePushController, RunNotificationsController } from '../push.controller'
import { GetWeekController, ClosePlanController, GetClosingSummaryController } from '../plan.controller'
import { ValidationException } from '../../types/validation-exception'
import { env } from '../../config/env'
import { envSchema } from '../../config/env'

describe('Push controllers', () => {
    let pushService: any
    let notificationService: any

    beforeEach(() => {
        pushService = {
            getPublicKey: vi.fn().mockReturnValue({ publicKey: null }),
            subscribe: vi.fn(),
            unsubscribe: vi.fn(),
        }
        notificationService = { run: vi.fn().mockResolvedValue({ configured: true, quietHours: false, usersEvaluated: 1, sent: 1 }) }
    })

    afterEach(() => {
        ; (env as any).CRON_SECRET = undefined
    })

    it('GET /push/public-key', async () => {
        expect(await new GetPushPublicKeyController(pushService).handle({})).toEqual({ statusCode: 200, body: { publicKey: null } })
    })

    it('POST /push/subscribe usa o baseUserId e o user-agent', async () => {
        const sut = new SubscribePushController(pushService)
        await expect(sut.handle({ userId: 'u', body: { endpoint: 'nao-url', keys: { p256dh: 'p', auth: 'a' } } })).rejects.toThrow(ValidationException)
        await expect(sut.handle({ userId: 'u', body: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } } })).rejects.toThrow(ValidationException)

        const response = await sut.handle({
            userId: 'couple',
            baseUserId: 'u',
            headers: { 'user-agent': 'Chrome' },
            body: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } },
        })
        expect(response.statusCode).toBe(204)
        expect(pushService.subscribe).toHaveBeenCalledWith('u', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, 'Chrome')
    })

    it('DELETE /push/subscribe', async () => {
        await new UnsubscribePushController(pushService).handle({ userId: 'u', baseUserId: 'u', body: { endpoint: 'https://push.example/abc' } })
        expect(pushService.unsubscribe).toHaveBeenCalledWith('u', 'https://push.example/abc')
    })

    describe('POST /internal/notifications/run', () => {
        it('503 sem CRON_SECRET configurado', async () => {
            const response = await new RunNotificationsController(notificationService).handle({ headers: { 'x-cron-secret': 'x' } })
            expect(response.statusCode).toBe(503)
            expect(notificationService.run).not.toHaveBeenCalled()
        })

        it('401 com segredo errado ou ausente', async () => {
            ; (env as any).CRON_SECRET = 'segredo-certo'
            const sut = new RunNotificationsController(notificationService)
            expect((await sut.handle({ headers: { 'x-cron-secret': 'errado' } })).statusCode).toBe(401)
            expect((await sut.handle({ headers: {} })).statusCode).toBe(401)
            expect(notificationService.run).not.toHaveBeenCalled()
        })

        it('roda com o segredo certo', async () => {
            ; (env as any).CRON_SECRET = 'segredo-certo'
            const response = await new RunNotificationsController(notificationService).handle({ headers: { 'x-cron-secret': 'segredo-certo' } })
            expect(response).toEqual({ statusCode: 200, body: { configured: true, quietHours: false, usersEvaluated: 1, sent: 1 } })
        })
    })
})

describe('Week / close controllers', () => {
    let planService: any
    let familyAccess: any

    beforeEach(() => {
        planService = {
            getWeek: vi.fn().mockResolvedValue({ enabled: false }),
            getClosingSummary: vi.fn().mockResolvedValue({}),
            closePlan: vi.fn().mockResolvedValue({ status: 'CLOSED' }),
        }
        familyAccess = { assertCanWrite: vi.fn() }
    })

    it('GET week valida a data', async () => {
        const sut = new GetWeekController(planService)
        await expect(sut.handle({ userId: 'u', params: { year: '2026', month: '11' }, query: { date: '25/11/2026' } })).rejects.toThrow(ValidationException)
        await sut.handle({ userId: 'u', params: { year: '2026', month: '11' }, query: { date: '2026-11-25' } })
        expect(planService.getWeek).toHaveBeenCalledWith('u', 2026, 11, '2026-11-25')
    })

    it('GET closing-summary', async () => {
        await new GetClosingSummaryController(planService).handle({ userId: 'u', params: { year: '2026', month: '11' } })
        expect(planService.getClosingSummary).toHaveBeenCalledWith('u', 2026, 11)
    })

    it('POST close valida decisões e exige escrita', async () => {
        const sut = new ClosePlanController(planService, familyAccess)
        await expect(sut.handle({ userId: 'u', params: { year: '2026', month: '11' }, body: { wishDecisions: [{ wishId: 'w', decision: 'X' }] } })).rejects.toThrow(ValidationException)

        await sut.handle({ userId: 'u', baseUserId: 'u', params: { year: '2026', month: '11' }, body: {} })
        expect(familyAccess.assertCanWrite).toHaveBeenCalledWith('u', 'u')
        expect(planService.closePlan).toHaveBeenCalledWith('u', 2026, 11, { wishDecisions: [] })
    })
})

describe('env — variáveis opcionais do push', () => {
    const base = {
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/dominio?schema=public',
        JWT_SECRET: 'a'.repeat(32),
        PLUGGY_CREDENTIALS_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    }

    it('ausentes ou vazias viram undefined', () => {
        const parsed = envSchema.parse({ ...base, VAPID_PUBLIC_KEY: '  ', CRON_SECRET: '' })
        expect(parsed.VAPID_PUBLIC_KEY).toBeUndefined()
        expect(parsed.CRON_SECRET).toBeUndefined()
        expect(parsed.VAPID_SUBJECT).toBeUndefined()
    })

    it('preenchidas passam', () => {
        expect(envSchema.parse({ ...base, VAPID_SUBJECT: 'mailto:a@b.com' }).VAPID_SUBJECT).toBe('mailto:a@b.com')
    })
})
