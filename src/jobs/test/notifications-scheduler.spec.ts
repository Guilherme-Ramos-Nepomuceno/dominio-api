import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { BOOT_DELAY_MS, msUntilNextRun, startNotificationsScheduler } from '../notifications-scheduler'
import { NotificationRunResult } from '../../types/usecases/push.usecase'

const result: NotificationRunResult = { configured: true, quietHours: false, usersEvaluated: 2, sent: 1 }
const MINUTE = 60_000

describe('msUntilNextRun', () => {
    it('antes do minuto 5, espera até o :05 da mesma hora', () => {
        expect(msUntilNextRun(new Date('2026-11-14T13:02:30Z'))).toBe(2.5 * MINUTE)
    })

    it('depois do minuto 5, espera até o :05 da hora seguinte', () => {
        expect(msUntilNextRun(new Date('2026-11-14T13:40:00Z'))).toBe(25 * MINUTE)
    })

    it('exatamente no :05, agenda a próxima hora (não roda duas vezes)', () => {
        expect(msUntilNextRun(new Date('2026-11-14T13:05:00.000Z'))).toBe(60 * MINUTE)
    })

    it('vira o dia', () => {
        expect(msUntilNextRun(new Date('2026-11-14T23:30:00Z'))).toBe(35 * MINUTE)
    })
})

describe('startNotificationsScheduler', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-11-14T13:00:00Z'))
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    const silent = { log: () => { }, logError: () => { } }

    it('roda logo depois do boot e depois no minuto :05 de cada hora', async () => {
        const run = vi.fn().mockResolvedValue(result)
        const scheduler = startNotificationsScheduler({ run, ...silent })

        expect(run).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(BOOT_DELAY_MS) // 13:00:30
        expect(run).toHaveBeenCalledTimes(1)

        await vi.advanceTimersByTimeAsync(4.5 * MINUTE) // 13:05:00
        expect(run).toHaveBeenCalledTimes(2)

        await vi.advanceTimersByTimeAsync(60 * MINUTE) // 14:05:00
        expect(run).toHaveBeenCalledTimes(3)

        scheduler.stop()
    })

    it('uma falha não derruba o agendamento', async () => {
        const logError = vi.fn()
        const run = vi.fn().mockRejectedValueOnce(new Error('banco fora')).mockResolvedValue(result)
        const scheduler = startNotificationsScheduler({ run, log: () => { }, logError })

        await vi.advanceTimersByTimeAsync(BOOT_DELAY_MS)
        expect(logError).toHaveBeenCalledWith('[notifications.job] falha na rodada:', expect.any(Error))

        await vi.advanceTimersByTimeAsync(4.5 * MINUTE)
        expect(run).toHaveBeenCalledTimes(2)

        scheduler.stop()
    })

    it('não encavala uma rodada com outra ainda em andamento', async () => {
        let release!: () => void
        const run = vi.fn().mockImplementation(() => new Promise<NotificationRunResult>((resolve) => { release = () => resolve(result) }))
        const scheduler = startNotificationsScheduler({ run, ...silent })

        const first = scheduler.tick()
        await scheduler.tick()
        expect(run).toHaveBeenCalledTimes(1)

        release()
        await first
        scheduler.stop()
    })

    it('stop cancela as próximas rodadas', async () => {
        const run = vi.fn().mockResolvedValue(result)
        const scheduler = startNotificationsScheduler({ run, ...silent })
        scheduler.stop()

        await vi.advanceTimersByTimeAsync(2 * 60 * MINUTE)
        expect(run).not.toHaveBeenCalled()
    })

    it('loga o resumo de cada rodada', async () => {
        const log = vi.fn()
        const run = vi.fn()
            .mockResolvedValueOnce(result)
            .mockResolvedValueOnce({ ...result, quietHours: true })
            .mockResolvedValueOnce({ ...result, configured: false })
        const scheduler = startNotificationsScheduler({ run, log, logError: () => { } })

        await scheduler.tick()
        await scheduler.tick()
        await scheduler.tick()

        expect(log).toHaveBeenCalledWith('[notifications.job] avaliados=2 enviados=1')
        expect(log).toHaveBeenCalledWith('[notifications.job] fora do horário de envio')
        expect(log).toHaveBeenCalledWith('[notifications.job] push desligado (VAPID não configurado)')
        scheduler.stop()
    })
})
