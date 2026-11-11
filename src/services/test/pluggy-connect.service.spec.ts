import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluggyService } from '../pluggy.service'
import { hashWebhookSecret, PLUGGY_WEBHOOK_SECRET_HEADER } from '../../utils/pluggy-webhook'

const sdk = {
    createWebhook: vi.fn(),
    deleteWebhook: vi.fn(),
    createConnectToken: vi.fn(),
    fetchConnectors: vi.fn(),
    fetchItem: vi.fn(),
    fetchAllTransactions: vi.fn(),
}
const constructed: Array<{ clientId: string; clientSecret: string }> = []

vi.mock('pluggy-sdk', () => ({
    PluggyClient: vi.fn().mockImplementation(function (this: any, opts: any) {
        constructed.push(opts)
        Object.assign(this, sdk)
    }),
}))

vi.mock('../../config/crypto', () => ({
    encrypt: (v: string) => `enc:${v}`,
    decrypt: (v: string) => v.replace(/^enc:/, ''),
}))

const envMock = vi.hoisted(() => ({ env: { API_PUBLIC_URL: 'https://api.test' as string | undefined } }))
vi.mock('../../config/env', () => envMock)

function connection(overrides: Record<string, any> = {}) {
    return {
        id: 'conn-1',
        userId: 'user-1',
        clientIdCiphertext: 'enc:old-id',
        clientSecretCiphertext: 'enc:old-secret',
        syncStartedAt: null,
        webhookId: null,
        webhookSecretHash: null,
        items: [
            {
                id: 'item-1',
                pluggyItemId: 'p-item-1',
                lastSyncedAt: new Date(),
                syncFromDate: null,
                accountMappings: [{ id: 'map-1', pluggyAccountId: 'acc-1', cardId: 'card-1', paymentMethod: 'DEBIT' }],
            },
        ],
        ...overrides,
    }
}

describe('PluggyService — connect token e webhook', () => {
    let pluggyRepository: any
    let eventService: any
    let sut: PluggyService

    beforeEach(() => {
        vi.clearAllMocks()
        constructed.length = 0
        envMock.env.API_PUBLIC_URL = 'https://api.test'
        sdk.createWebhook.mockResolvedValue({ id: 'wh-new', event: 'item/updated' })
        sdk.createConnectToken.mockResolvedValue({ accessToken: 'connect-token' })
        sdk.fetchConnectors.mockResolvedValue({ results: [] })
        sdk.fetchItem.mockResolvedValue({ id: 'p-item-2' })
        sdk.fetchAllTransactions.mockResolvedValue([])
        pluggyRepository = {
            findConnectionByUserId: vi.fn().mockResolvedValue(connection()),
            upsertConnection: vi.fn().mockResolvedValue({ id: 'conn-1' }),
            setWebhook: vi.fn().mockResolvedValue(undefined),
            findItemByPluggyItemId: vi.fn().mockResolvedValue(null),
            createItem: vi.fn().mockResolvedValue({ id: 'item-2', pluggyItemId: 'p-item-2', syncFromDate: null }),
            tryAcquireSyncLock: vi.fn().mockResolvedValue(true),
            releaseSyncLock: vi.fn(),
            findPendingByUserId: vi.fn().mockResolvedValue([]),
            findIdentityRegistry: vi.fn().mockResolvedValue([]),
            updateItemLastSyncedAt: vi.fn(),
            deletePendingByExternalIds: vi.fn(),
            updatePending: vi.fn(),
        }
        eventService = { trackSafe: vi.fn() }
        sut = new PluggyService(
            pluggyRepository,
            {} as any,
            { findAll: vi.fn().mockResolvedValue([]) } as any,
            {} as any,
            {} as any,
            { findAll: vi.fn().mockResolvedValue([]), create: vi.fn().mockImplementation(async (d: any) => ({ id: `cat-${d.type}`, ...d })), update: vi.fn() } as any,
            { findById: vi.fn().mockResolvedValue({ id: 'user-1', familyId: null }) } as any,
            {} as any,
            { suggestMany: vi.fn().mockResolvedValue([]) } as any,
            eventService,
            { findByUserId: vi.fn().mockResolvedValue(null) } as any,
        )
    })

    it('connect token: com as credenciais da pessoa, amarrado a ela e sem item duplicado', async () => {
        const result = await sut.createConnectToken('user-1')
        expect(result).toEqual({ accessToken: 'connect-token' })
        expect(sdk.createConnectToken).toHaveBeenCalledWith(undefined, { clientUserId: 'user-1', avoidDuplicates: true })
        expect(constructed[0]).toEqual({ clientId: 'old-id', clientSecret: 'old-secret' })
    })

    it('sem conexão salva → 404', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(null)
        await expect(sut.createConnectToken('user-1')).rejects.toMatchObject({ statusCode: 404 })
    })

    it('registra o webhook item/updated uma vez, com segredo no header e só o hash no banco', async () => {
        await sut.createConnectToken('user-1')

        expect(sdk.createWebhook).toHaveBeenCalledWith('item/updated', 'https://api.test/webhooks/pluggy/conn-1', {
            [PLUGGY_WEBHOOK_SECRET_HEADER]: expect.any(String),
        })
        const secret = sdk.createWebhook.mock.calls[0][2][PLUGGY_WEBHOOK_SECRET_HEADER]
        expect(pluggyRepository.setWebhook).toHaveBeenCalledWith('conn-1', 'wh-new', hashWebhookSecret(secret))
    })

    it('já tem webhook → não cria outro', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1' }))
        await sut.createConnectToken('user-1')
        expect(sdk.createWebhook).not.toHaveBeenCalled()
    })

    it('sem API_PUBLIC_URL (dev local) → não registra webhook', async () => {
        envMock.env.API_PUBLIC_URL = undefined
        await sut.createConnectToken('user-1')
        expect(sdk.createWebhook).not.toHaveBeenCalled()
    })

    it('falha ao criar o webhook não impede o connect token', async () => {
        sdk.createWebhook.mockRejectedValue(new Error('pluggy fora'))
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        await expect(sut.createConnectToken('user-1')).resolves.toEqual({ accessToken: 'connect-token' })
        expect(pluggyRepository.setWebhook).not.toHaveBeenCalled()
        spy.mockRestore()
    })

    it('Pluggy recusando o token → 502 com mensagem para a pessoa', async () => {
        sdk.createConnectToken.mockRejectedValue(new Error('403'))
        await expect(sut.createConnectToken('user-1')).rejects.toMatchObject({ statusCode: 502 })
    })

    it('trocar credencial apaga o webhook da aplicação anterior (com a credencial anterior) e registra um novo', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-old' }))

        await sut.saveCredentials('user-1', 'new-id', 'new-secret')

        const oldClientIndex = constructed.findIndex((c) => c.clientId === 'old-id')
        expect(oldClientIndex).toBeGreaterThanOrEqual(0)
        expect(sdk.deleteWebhook).toHaveBeenCalledWith('wh-old')
        expect(pluggyRepository.upsertConnection).toHaveBeenCalledWith('user-1', 'enc:new-id', 'enc:new-secret')
        expect(sdk.createWebhook).toHaveBeenCalledTimes(1)
        expect(pluggyRepository.setWebhook).toHaveBeenCalledWith('conn-1', 'wh-new', expect.any(String))
    })

    it('credencial inválida não grava nada nem mexe em webhook', async () => {
        sdk.fetchConnectors.mockRejectedValue(new Error('401'))
        await expect(sut.saveCredentials('user-1', 'x', 'y')).rejects.toMatchObject({ statusCode: 400 })
        expect(pluggyRepository.upsertConnection).not.toHaveBeenCalled()
        expect(sdk.deleteWebhook).not.toHaveBeenCalled()
    })

    it('adicionar item (vindo do widget) garante o webhook', async () => {
        await sut.addItem('user-1', 'p-item-2')
        expect(pluggyRepository.createItem).toHaveBeenCalledWith('conn-1', 'p-item-2', undefined)
        expect(sdk.createWebhook).toHaveBeenCalledTimes(1)
    })

    it('sync do webhook ignora o intervalo mínimo do automático (sync de agora há pouco)', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1' }))

        const fromLogin = await sut.sync('user-1', { auto: true })
        expect(fromLogin).toMatchObject({ skipped: true, reason: 'RECENT' })

        const fromWebhook = await sut.sync('user-1', { source: 'webhook' })
        expect(fromWebhook).toMatchObject({ skipped: false })
        expect(eventService.trackSafe).toHaveBeenCalledWith('user-1', 'pluggy_sync_completed', expect.objectContaining({ source: 'webhook' }))
    })

    it('sync do webhook não lança quando a Pluggy falha', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1' }))
        sdk.fetchAllTransactions.mockRejectedValue(new Error('pluggy fora'))
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        await expect(sut.sync('user-1', { source: 'webhook' })).resolves.toMatchObject({ skipped: true, reason: 'FAILED' })
        spy.mockRestore()
    })

    it('sync registra o webhook de conexões antigas (de antes do webhook existir)', async () => {
        await sut.sync('user-1')
        expect(sdk.createWebhook).toHaveBeenCalledTimes(1)
    })

    it('status da conexão diz se o webhook está ativo', async () => {
        expect((await sut.getConnectionStatus('user-1')).webhookActive).toBe(false)
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1' }))
        expect((await sut.getConnectionStatus('user-1')).webhookActive).toBe(true)
    })
})
