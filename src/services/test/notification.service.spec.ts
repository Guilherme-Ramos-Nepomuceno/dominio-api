import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NotificationService, MAX_NOTIFICATIONS_PER_WEEK, BANK_TRANSACTIONS_KIND } from '../notification.service'
import { PushService } from '../push.service'

// Domingo 01/11/2026, 10h em Brasília (13h UTC).
const SUNDAY_10H = new Date('2026-11-01T13:00:00Z')

describe('PushService', () => {
    let repo: any
    let sender: any
    let sut: PushService

    beforeEach(() => {
        repo = {
            upsertSubscription: vi.fn(),
            deleteSubscription: vi.fn(),
            deleteSubscriptionById: vi.fn(),
            findSubscriptionsByUserId: vi.fn().mockResolvedValue([
                { id: 's1', endpoint: 'https://a', p256dh: 'p', auth: 'a' },
                { id: 's2', endpoint: 'https://b', p256dh: 'p', auth: 'a' },
            ]),
            touchSubscription: vi.fn(),
        }
        sender = { isConfigured: vi.fn().mockReturnValue(true), publicKey: vi.fn().mockReturnValue('PUB'), send: vi.fn() }
        sut = new PushService(repo, sender)
    })

    it('chave pública (null quando não configurado)', () => {
        expect(sut.getPublicKey()).toEqual({ publicKey: 'PUB' })
        sender.publicKey.mockReturnValueOnce(null)
        expect(sut.getPublicKey()).toEqual({ publicKey: null })
    })

    it('inscreve por endpoint; sem VAPID → 503', async () => {
        await sut.subscribe('user-id', { endpoint: 'https://a', keys: { p256dh: 'p', auth: 'a' } }, 'Firefox')
        expect(repo.upsertSubscription).toHaveBeenCalledWith({ userId: 'user-id', endpoint: 'https://a', p256dh: 'p', auth: 'a', userAgent: 'Firefox' })

        sender.isConfigured.mockReturnValue(false)
        await expect(sut.subscribe('user-id', { endpoint: 'https://a', keys: { p256dh: 'p', auth: 'a' } })).rejects.toMatchObject({ statusCode: 503 })
    })

    it('remove inscrição que respondeu 404/410 e conta só as entregues', async () => {
        sender.send.mockResolvedValueOnce('gone').mockResolvedValueOnce('ok')
        const delivered = await sut.sendToUser('user-id', { title: 't', body: 'b', url: '/week' }, SUNDAY_10H)
        expect(delivered).toBe(1)
        expect(repo.deleteSubscriptionById).toHaveBeenCalledWith('s1')
        expect(repo.touchSubscription).toHaveBeenCalledWith('s2', SUNDAY_10H)
    })

    it('sem VAPID não envia nada', async () => {
        sender.isConfigured.mockReturnValue(false)
        expect(await sut.sendToUser('user-id', { title: 't', body: 'b', url: '/' })).toBe(0)
        expect(sender.send).not.toHaveBeenCalled()
    })
})

describe('NotificationService', () => {
    let pushRepo: any
    let pushService: any
    let sender: any
    let settingRepo: any
    let userRepo: any
    let planRepo: any
    let planService: any
    let sut: NotificationService

    const week = (overrides: any = {}) => ({
        enabled: true,
        weekStart: '2026-11-01',
        weekEnd: '2026-11-07',
        limit: 466.67,
        spentThisWeek: 0,
        ...overrides,
    })

    beforeEach(() => {
        pushRepo = {
            findUserIdsWithSubscriptions: vi.fn().mockResolvedValue(['user-id']),
            countLogsSince: vi.fn().mockResolvedValue(0),
            tryCreateLog: vi.fn().mockResolvedValue(true),
            deleteLog: vi.fn(),
        }
        pushService = { sendToUser: vi.fn().mockResolvedValue(1) }
        sender = { isConfigured: vi.fn().mockReturnValue(true) }
        settingRepo = { findByUserId: vi.fn().mockResolvedValue({ monthStartDay: 1, firstDayOfWeek: 0, notificationPrefs: null }) }
        userRepo = { findById: vi.fn().mockResolvedValue({ id: 'user-id', accountType: 'PERSONAL' }) }
        planRepo = { findPlan: vi.fn().mockResolvedValue(null) }
        planService = { getWeek: vi.fn().mockResolvedValue(week()) }
        sut = new NotificationService(pushRepo, pushService, sender, settingRepo, userRepo, planRepo, planService)
    })

    it('sem VAPID não faz nada', async () => {
        sender.isConfigured.mockReturnValue(false)
        expect(await sut.run(SUNDAY_10H)).toEqual({ configured: false, quietHours: false, usersEvaluated: 0, sent: 0 })
    })

    it('fora do horário (antes das 8h em Brasília) não envia', async () => {
        const result = await sut.run(new Date('2026-11-01T05:00:00Z')) // 02h em SP
        expect(result.quietHours).toBe(true)
        expect(pushRepo.findUserIdsWithSubscriptions).not.toHaveBeenCalled()
    })

    it('primeiro dia da semana + início do período sem plano confirmado: semana começou e hora de planejar', async () => {
        const result = await sut.run(SUNDAY_10H)

        expect(planService.getWeek).toHaveBeenCalledWith('user-id', 2026, 11, '2026-11-01', SUNDAY_10H)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledWith('user-id', 'WEEK_START', '2026-11-01', SUNDAY_10H)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledWith('user-id', 'MONTH_PLAN', '2026-11', SUNDAY_10H)
        const [, firstPayload] = pushService.sendToUser.mock.calls[0]
        expect(firstPayload.body).toBe('Sua semana começou: R$ 466,67 para gastar até sábado (07/11)')
        expect(firstPayload.url).toBe('/week')
        expect(pushService.sendToUser.mock.calls[1][1]).toEqual({
            title: 'Domine o mês. Fique no azul.',
            body: 'Monte o plano do mês em poucos minutos.',
            url: '/plan',
        })
        expect(result.sent).toBe(2)
    })

    it('início do período com rascunho: a chamada pede para revisar o rascunho', async () => {
        planRepo.findPlan.mockResolvedValueOnce({ status: 'DRAFT' })

        await sut.run(SUNDAY_10H)

        expect(pushService.sendToUser.mock.calls[1][1]).toEqual({
            title: 'Domine o mês. Fique no azul.',
            body: 'O rascunho do plano está pronto para revisar.',
            url: '/plan',
        })
    })

    it('80% do limite da semana', async () => {
        planService.getWeek.mockResolvedValueOnce(week({ spentThisWeek: 380 }))
        planRepo.findPlan.mockResolvedValueOnce({ status: 'CONFIRMED' })
        const monday = new Date('2026-11-02T13:00:00Z')
        await sut.run(monday)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledTimes(1)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledWith('user-id', 'WEEKLY_80', '2026-11-01', monday)
        expect(pushService.sendToUser.mock.calls[0][1].body).toBe('Você já usou 80% do limite da semana')
    })

    it('idempotente: aviso já registrado não é reenviado', async () => {
        pushRepo.tryCreateLog.mockResolvedValue(false)
        const result = await sut.run(SUNDAY_10H)
        expect(result.sent).toBe(0)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
    })

    it(`respeita o máximo de ${MAX_NOTIFICATIONS_PER_WEEK} por semana`, async () => {
        pushRepo.countLogsSince.mockResolvedValueOnce(MAX_NOTIFICATIONS_PER_WEEK - 1)
        const result = await sut.run(SUNDAY_10H)
        expect(result.sent).toBe(1)
        // O aviso do banco não conta no teto dos avisos do plano.
        expect(pushRepo.countLogsSince).toHaveBeenCalledWith('user-id', new Date(2026, 10, 1), [BANK_TRANSACTIONS_KIND, 'BANK_CONNECTION', 'BANK_CONSENT'])
    })

    it('nada entregue: libera o registro pra tentar de novo', async () => {
        pushService.sendToUser.mockResolvedValue(0)
        await sut.run(SUNDAY_10H)
        expect(pushRepo.deleteLog).toHaveBeenCalledWith('user-id', 'WEEK_START', '2026-11-01')
    })

    it('respeita as preferências e ignora conta do casal', async () => {
        settingRepo.findByUserId.mockResolvedValueOnce({ monthStartDay: 1, firstDayOfWeek: 0, notificationPrefs: { weekStart: false, weekly80: false, monthPlan: false } })
        expect((await sut.run(SUNDAY_10H)).sent).toBe(0)

        userRepo.findById.mockResolvedValueOnce({ id: 'user-id', accountType: 'COUPLE' })
        expect((await sut.run(SUNDAY_10H)).usersEvaluated).toBe(0)
    })

    it('limite semanal desligado: só o aviso do plano', async () => {
        planService.getWeek.mockResolvedValueOnce({ enabled: false, weekStart: '2026-11-01', weekEnd: '2026-11-07' })
        await sut.run(SUNDAY_10H)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledTimes(1)
        expect(pushRepo.tryCreateLog.mock.calls[0][1]).toBe('MONTH_PLAN')
    })

    it('erro num usuário não derruba o job', async () => {
        pushRepo.findUserIdsWithSubscriptions.mockResolvedValueOnce(['a', 'b'])
        planService.getWeek.mockRejectedValueOnce(new Error('boom'))
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        const result = await sut.run(SUNDAY_10H)
        expect(result.usersEvaluated).toBe(2)
        expect(result.sent).toBe(2)
        spy.mockRestore()
    })
})

describe('NotificationService.notifyBankTransactions', () => {
    let pushRepo: any
    let pushService: any
    let sender: any
    let settingRepo: any
    let pluggyRepo: any
    let sut: NotificationService

    const SINCE = new Date('2026-11-01T06:00:00Z')
    // 03h em Brasília (06h UTC) — fora do horário de envio.
    const SUNDAY_3H = new Date('2026-11-01T06:00:00Z')

    beforeEach(() => {
        pushRepo = {
            findUserIdsWithSubscriptions: vi.fn().mockResolvedValue(['user-id']),
            countLogsSince: vi.fn().mockResolvedValue(0),
            tryCreateLog: vi.fn().mockResolvedValue(true),
            deleteLog: vi.fn(),
        }
        pushService = { sendToUser: vi.fn().mockResolvedValue(1) }
        sender = { isConfigured: vi.fn().mockReturnValue(true) }
        settingRepo = { findByUserId: vi.fn().mockResolvedValue({ monthStartDay: 1, firstDayOfWeek: 0, notificationPrefs: null }) }
        pluggyRepo = {
            findConnectionByUserId: vi.fn().mockResolvedValue({ id: 'conn-1', bankNotifyPendingSince: SINCE }),
            countPendingCreatedSince: vi.fn().mockResolvedValue(4),
            clearBankNotifyPending: vi.fn(),
            findItemsWithCardsByUserId: vi.fn().mockResolvedValue([]),
        }
        sut = new NotificationService(pushRepo, pushService, sender, settingRepo, {} as any, {} as any, {} as any, pluggyRepo)
    })

    it('avisa quantos lançamentos novos esperam revisão, um por dia, e limpa a marca', async () => {
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_10H)).toBe(true)
        expect(pluggyRepo.countPendingCreatedSince).toHaveBeenCalledWith('user-id', SINCE)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledWith('user-id', BANK_TRANSACTIONS_KIND, '2026-11-01', SUNDAY_10H)
        expect(pushService.sendToUser).toHaveBeenCalledWith(
            'user-id',
            { title: 'Extrato do banco', body: '4 lançamentos novos do banco para revisar', url: '/bank-sync' },
            SUNDAY_10H,
        )
        expect(pluggyRepo.clearBankNotifyPending).toHaveBeenCalledWith('conn-1')
    })

    it('singular para um lançamento', async () => {
        pluggyRepo.countPendingCreatedSince.mockResolvedValue(1)
        await sut.notifyBankTransactions('user-id', SUNDAY_10H)
        expect(pushService.sendToUser.mock.calls[0][1].body).toBe('1 lançamento novo do banco para revisar')
    })

    it('sem marca (nada novo do webhook) → não faz nada', async () => {
        pluggyRepo.findConnectionByUserId.mockResolvedValue({ id: 'conn-1', bankNotifyPendingSince: null })
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_10H)).toBe(false)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
    })

    it('de madrugada: não envia e mantém a marca pro job das 8h', async () => {
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_3H)).toBe(false)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
        expect(pluggyRepo.clearBankNotifyPending).not.toHaveBeenCalled()
    })

    it('já revisou tudo pelo app → limpa a marca sem avisar', async () => {
        pluggyRepo.countPendingCreatedSince.mockResolvedValue(0)
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_10H)).toBe(false)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
        expect(pluggyRepo.clearBankNotifyPending).toHaveBeenCalledWith('conn-1')
    })

    it('aviso desligado nas preferências → limpa a marca sem avisar', async () => {
        settingRepo.findByUserId.mockResolvedValue({ notificationPrefs: { bankTransactions: false } })
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_10H)).toBe(false)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
        expect(pluggyRepo.clearBankNotifyPending).toHaveBeenCalledWith('conn-1')
    })

    it('já avisou hoje → não repete e a marca fica pra amanhã', async () => {
        pushRepo.tryCreateLog.mockResolvedValue(false)
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_10H)).toBe(false)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
        expect(pluggyRepo.clearBankNotifyPending).not.toHaveBeenCalled()
    })

    it('nada entregue → libera o registro do dia e mantém a marca', async () => {
        pushService.sendToUser.mockResolvedValue(0)
        expect(await sut.notifyBankTransactions('user-id', SUNDAY_10H)).toBe(false)
        expect(pushRepo.deleteLog).toHaveBeenCalledWith('user-id', BANK_TRANSACTIONS_KIND, '2026-11-01')
        expect(pluggyRepo.clearBankNotifyPending).not.toHaveBeenCalled()
    })

    it('o job de hora em hora entrega o aviso que chegou fora do horário', async () => {
        settingRepo.findByUserId.mockResolvedValue({ monthStartDay: 1, firstDayOfWeek: 0, notificationPrefs: { weekStart: false, weekly80: false, monthPlan: false } })
        ;(sut as any).userRepository = { findById: vi.fn().mockResolvedValue({ id: 'user-id', accountType: 'PERSONAL' }) }
        const result = await sut.run(SUNDAY_10H)
        expect(result.sent).toBe(1)
        expect(pushService.sendToUser.mock.calls[0][1].url).toBe('/bank-sync')
    })
})

describe('NotificationService.notifyBankHealth', () => {
    let pushRepo: any
    let pushService: any
    let sender: any
    let settingRepo: any
    let pluggyRepo: any
    let sut: NotificationService

    const DAY = 24 * 60 * 60 * 1000
    const item = (overrides: Record<string, any> = {}) => ({
        id: 'item-1',
        bankStatus: 'UPDATED',
        bankErrorCode: null,
        consentExpiresAt: new Date(SUNDAY_10H.getTime() + 300 * DAY),
        bankUpdatedAt: new Date(SUNDAY_10H.getTime() - DAY / 2),
        accountMappings: [{ id: 'map-1', card: { name: 'Nubank', bankName: 'nubank' } }],
        ...overrides,
    })

    beforeEach(() => {
        pushRepo = { tryCreateLog: vi.fn().mockResolvedValue(true), deleteLog: vi.fn() }
        pushService = { sendToUser: vi.fn().mockResolvedValue(1) }
        sender = { isConfigured: vi.fn().mockReturnValue(true) }
        settingRepo = { findByUserId: vi.fn().mockResolvedValue({ notificationPrefs: null }) }
        pluggyRepo = { findItemsWithCardsByUserId: vi.fn().mockResolvedValue([item()]) }
        sut = new NotificationService(pushRepo, pushService, sender, settingRepo, {} as any, {} as any, {} as any, pluggyRepo)
    })

    it('conexão saudável não avisa', async () => {
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(0)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
    })

    it('conexão que caiu avisa com o nome do cartão e leva pra tela de banco', async () => {
        pluggyRepo.findItemsWithCardsByUserId.mockResolvedValue([item({ bankStatus: 'LOGIN_ERROR' })])
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(1)
        expect(pushRepo.tryCreateLog).toHaveBeenCalledWith('user-id', 'BANK_CONNECTION', expect.stringContaining('item-1:RECONNECT:'), SUNDAY_10H)
        const [, payload] = pushService.sendToUser.mock.calls[0]
        expect(payload.url).toBe('/bank-sync')
        expect(payload.body).toContain('com Nubank')
    })

    it('autorização perto de vencer avisa uma vez por estágio', async () => {
        pluggyRepo.findItemsWithCardsByUserId.mockResolvedValue([item({ consentExpiresAt: new Date(SUNDAY_10H.getTime() + 10 * DAY) })])
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(1)
        expect(pushRepo.tryCreateLog.mock.calls[0][1]).toBe('BANK_CONSENT')
        pushRepo.tryCreateLog.mockResolvedValue(false)
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(0)
    })

    it('banco sem conta ligada não gera aviso', async () => {
        pluggyRepo.findItemsWithCardsByUserId.mockResolvedValue([item({ bankStatus: 'LOGIN_ERROR', accountMappings: [] })])
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(0)
    })

    it('preferência desligada, fora do horário ou sem VAPID: nada', async () => {
        pluggyRepo.findItemsWithCardsByUserId.mockResolvedValue([item({ bankStatus: 'LOGIN_ERROR' })])
        settingRepo.findByUserId.mockResolvedValue({ notificationPrefs: { bankConnection: false } })
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(0)

        settingRepo.findByUserId.mockResolvedValue({ notificationPrefs: null })
        expect(await sut.notifyBankHealth('user-id', new Date('2026-11-01T06:00:00Z'))).toBe(0)

        sender.isConfigured.mockReturnValue(false)
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(0)
        expect(pushService.sendToUser).not.toHaveBeenCalled()
    })

    it('push que não chegou libera o registro pra tentar de novo', async () => {
        pluggyRepo.findItemsWithCardsByUserId.mockResolvedValue([item({ bankStatus: 'LOGIN_ERROR' })])
        pushService.sendToUser.mockResolvedValue(0)
        expect(await sut.notifyBankHealth('user-id', SUNDAY_10H)).toBe(0)
        expect(pushRepo.deleteLog).toHaveBeenCalledWith('user-id', 'BANK_CONNECTION', expect.stringContaining('item-1:RECONNECT:'))
    })
})
