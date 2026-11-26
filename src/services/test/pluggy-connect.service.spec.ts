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
    updateWebhook: vi.fn(),
    deleteItem: vi.fn(),
    fetchTransaction: vi.fn(),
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
        sdk.updateWebhook.mockResolvedValue({ id: 'wh-1', event: 'all' })
        sdk.deleteItem.mockResolvedValue(undefined)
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
            updateItemHealth: vi.fn().mockResolvedValue(undefined),
            setWebhookEvent: vi.fn().mockResolvedValue(undefined),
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

    it('registra o webhook (evento all) uma vez, com segredo no header e só o hash no banco', async () => {
        await sut.createConnectToken('user-1')

        expect(sdk.createWebhook).toHaveBeenCalledWith('all', 'https://api.test/webhooks/pluggy/conn-1', {
            [PLUGGY_WEBHOOK_SECRET_HEADER]: expect.any(String),
        })
        const secret = sdk.createWebhook.mock.calls[0][2][PLUGGY_WEBHOOK_SECRET_HEADER]
        expect(pluggyRepository.setWebhook).toHaveBeenCalledWith('conn-1', 'wh-new', hashWebhookSecret(secret), 'all')
    })

    it('já tem webhook all → não cria nem altera', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1', webhookEvent: 'all' }))
        await sut.createConnectToken('user-1')
        expect(sdk.createWebhook).not.toHaveBeenCalled()
        expect(sdk.updateWebhook).not.toHaveBeenCalled()
    })

    it('webhook antigo (só item/updated) → troca o evento no mesmo webhook, mantendo URL e segredo', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1', webhookEvent: null }))
        await sut.createConnectToken('user-1')
        expect(sdk.updateWebhook).toHaveBeenCalledWith('wh-1', { event: 'all' })
        expect(pluggyRepository.setWebhookEvent).toHaveBeenCalledWith('conn-1', 'all')
        expect(sdk.createWebhook).not.toHaveBeenCalled()
    })

    it('webhook antigo que sumiu da Pluggy (404) → registra um novo', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({ webhookId: 'wh-1', webhookEvent: null }))
        sdk.updateWebhook.mockRejectedValue({ code: 404, message: 'not found' })
        await sut.createConnectToken('user-1')
        expect(sdk.createWebhook).toHaveBeenCalledTimes(1)
        expect(pluggyRepository.setWebhook).toHaveBeenCalledWith('conn-1', 'wh-new', expect.any(String), 'all')
    })

    it('connect token de reconexão abre o widget no item que já existe', async () => {
        await sut.createConnectToken('user-1', 'item-1')
        expect(sdk.createConnectToken).toHaveBeenCalledWith('p-item-1', { clientUserId: 'user-1', avoidDuplicates: true })
    })

    it('reconectar item que não é da pessoa → 404', async () => {
        await expect(sut.createConnectToken('user-1', 'item-de-outro')).rejects.toMatchObject({ statusCode: 404 })
        expect(sdk.createConnectToken).not.toHaveBeenCalled()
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
        expect(pluggyRepository.setWebhook).toHaveBeenCalledWith('conn-1', 'wh-new', expect.any(String), 'all')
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

describe('PluggyService — saúde da conexão, remover banco e transações do webhook', () => {
    let pluggyRepository: any
    let sut: PluggyService

    const itemWithHealth = (overrides: Record<string, any> = {}) => ({
        id: 'item-1',
        pluggyItemId: 'p-item-1',
        lastSyncedAt: new Date(),
        syncFromDate: null,
        bankStatus: null,
        bankErrorCode: null,
        consentExpiresAt: null,
        bankUpdatedAt: null,
        accountMappings: [{ id: 'map-1', pluggyAccountId: 'acc-1', cardId: 'card-1', paymentMethod: 'DEBIT' }],
        ...overrides,
    })

    beforeEach(() => {
        vi.clearAllMocks()
        envMock.env.API_PUBLIC_URL = undefined
        sdk.fetchAllTransactions.mockResolvedValue([])
        sdk.deleteItem.mockResolvedValue(undefined)
        sdk.fetchItem.mockResolvedValue({
            id: 'p-item-1',
            status: 'UPDATED',
            executionStatus: 'SUCCESS',
            error: null,
            consentExpiresAt: '2027-09-17T19:37:27.619Z',
            lastUpdatedAt: '2026-11-14T00:10:21.522Z',
        })
        pluggyRepository = {
            findConnectionByUserId: vi.fn().mockResolvedValue(connection({ items: [itemWithHealth()] })),
            tryAcquireSyncLock: vi.fn().mockResolvedValue(true),
            releaseSyncLock: vi.fn(),
            findPendingByUserId: vi.fn().mockResolvedValue([]),
            findIdentityRegistry: vi.fn().mockResolvedValue([]),
            updateItemLastSyncedAt: vi.fn(),
            deletePendingByExternalIds: vi.fn(),
            updatePending: vi.fn(),
            updateItemHealth: vi.fn().mockResolvedValue(undefined),
            deleteItem: vi.fn().mockResolvedValue({}),
            deletePendingByExternalIdsForItem: vi.fn().mockResolvedValue({ count: 2 }),
            findPendingByExternalIdsForItem: vi.fn().mockResolvedValue([]),
            deletePendingByIds: vi.fn().mockResolvedValue({ count: 1 }),
        }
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
            { trackSafe: vi.fn() } as any,
            { findByUserId: vi.fn().mockResolvedValue(null) } as any,
        )
    })

    it('sync guarda o que a Pluggy diz do item (status, autorização, última atualização)', async () => {
        await sut.sync('user-1')
        expect(pluggyRepository.updateItemHealth).toHaveBeenCalledWith('item-1', {
            bankStatus: 'UPDATED',
            bankExecutionStatus: 'SUCCESS',
            bankErrorCode: null,
            consentExpiresAt: new Date('2027-09-17T19:37:27.619Z'),
            bankUpdatedAt: new Date('2026-11-14T00:10:21.522Z'),
            healthCheckedAt: expect.any(Date),
        })
    })

    it('item que sumiu da Pluggy vira DELETED e não derruba o sync (pula as transações dele)', async () => {
        sdk.fetchItem.mockRejectedValue({ code: 404, message: 'Item not found' })
        const result = await sut.sync('user-1')
        expect(result).toMatchObject({ skipped: false })
        expect(pluggyRepository.updateItemHealth).toHaveBeenCalledWith('item-1', expect.objectContaining({ bankStatus: 'DELETED' }))
        expect(sdk.fetchAllTransactions).not.toHaveBeenCalled()
    })

    it('falha passageira ao consultar o item não muda a saúde guardada', async () => {
        sdk.fetchItem.mockRejectedValue(new Error('timeout'))
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        await sut.sync('user-1')
        expect(pluggyRepository.updateItemHealth).not.toHaveBeenCalled()
        expect(sdk.fetchAllTransactions).toHaveBeenCalled()
        spy.mockRestore()
    })

    it('status devolve a saúde de cada banco já resumida pra tela', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(
            connection({ items: [itemWithHealth({ bankStatus: 'LOGIN_ERROR', consentExpiresAt: new Date(Date.now() + 40 * 86400000) })] }),
        )
        const status = await sut.getConnectionStatus('user-1')
        expect(status.items[0]).toMatchObject({ health: 'RECONNECT', bankStatus: 'LOGIN_ERROR', consentDaysLeft: 40 })
    })

    it('remover banco apaga na Pluggy e depois aqui', async () => {
        await sut.removeItem('user-1', 'item-1')
        expect(sdk.deleteItem).toHaveBeenCalledWith('p-item-1')
        expect(pluggyRepository.deleteItem).toHaveBeenCalledWith('item-1')
        expect(sdk.deleteItem.mock.invocationCallOrder[0]).toBeLessThan(pluggyRepository.deleteItem.mock.invocationCallOrder[0])
    })

    it('remover banco que já não existe na Pluggy (404) remove aqui mesmo assim', async () => {
        sdk.deleteItem.mockRejectedValue({ code: 404 })
        await sut.removeItem('user-1', 'item-1')
        expect(pluggyRepository.deleteItem).toHaveBeenCalledWith('item-1')
    })

    it('Pluggy fora ao remover → 502 e nada muda aqui', async () => {
        sdk.deleteItem.mockRejectedValue(new Error('503'))
        await expect(sut.removeItem('user-1', 'item-1')).rejects.toMatchObject({ statusCode: 502 })
        expect(pluggyRepository.deleteItem).not.toHaveBeenCalled()
    })

    it('remover item que não é da pessoa → 404', async () => {
        await expect(sut.removeItem('user-1', 'item-x')).rejects.toMatchObject({ statusCode: 404 })
        expect(sdk.deleteItem).not.toHaveBeenCalled()
    })

    it('transações apagadas no banco saem da revisão daquele item', async () => {
        const count = await sut.handleBankTransactionsDeleted('user-1', 'p-item-1', ['t1', 't2'])
        expect(count).toBe(2)
        expect(pluggyRepository.deletePendingByExternalIdsForItem).toHaveBeenCalledWith('p-item-1', ['t1', 't2'])
    })

    it('transações apagadas de um item que não é da pessoa são ignoradas', async () => {
        expect(await sut.handleBankTransactionsDeleted('user-1', 'p-item-x', ['t1'])).toBe(0)
        expect(pluggyRepository.deletePendingByExternalIdsForItem).not.toHaveBeenCalled()
    })

    it('transação corrigida no banco atualiza valor/data/descrição do banco, sem tocar no nome escolhido', async () => {
        pluggyRepository.findPendingByExternalIdsForItem.mockResolvedValue([
            { id: 'pend-1', externalId: 't1', originalDescription: 'PIX ANTIGO', description: 'Mercado' },
        ])
        sdk.fetchTransaction.mockResolvedValue({ id: 't1', date: '2026-11-13T00:00:00.000Z', amount: -42.5, type: 'DEBIT', description: 'PIX MERCADO' })
        const count = await sut.handleBankTransactionsUpdated('user-1', 'p-item-1', ['t1', 't-nao-pendente'])
        expect(count).toBe(1)
        expect(pluggyRepository.findPendingByExternalIdsForItem).toHaveBeenCalledWith('p-item-1', ['t1', 't-nao-pendente'])
        expect(pluggyRepository.updatePending).toHaveBeenCalledWith('pend-1', {
            date: new Date('2026-11-13T00:00:00.000Z'),
            amount: 42.5,
            type: 'EXPENSE',
            originalDescription: 'PIX MERCADO',
        })
    })

    it('transação corrigida que já sumiu do banco sai da revisão', async () => {
        pluggyRepository.findPendingByExternalIdsForItem.mockResolvedValue([{ id: 'pend-1', externalId: 't1', originalDescription: 'X' }])
        sdk.fetchTransaction.mockRejectedValue({ code: 404 })
        await sut.handleBankTransactionsUpdated('user-1', 'p-item-1', ['t1'])
        expect(pluggyRepository.deletePendingByIds).toHaveBeenCalledWith(['pend-1'])
    })
})

describe('PluggyService — categoria escolhida na revisão', () => {
    const pendingRow = { id: 'pend-1', date: new Date('2026-11-20'), amount: 10, matchedManualTransactionId: null, accountMapping: { id: 'map-1', cardId: 'card-1', itemId: 'item-1' } }
    let pluggyRepository: any
    let categoryRepository: any
    let sut: PluggyService

    beforeEach(() => {
        pluggyRepository = {
            findPendingByIds: vi.fn().mockResolvedValue([pendingRow]),
            updatePending: vi.fn().mockImplementation(async (id: string, data: any) => ({ ...pendingRow, id, ...data })),
        }
        categoryRepository = { findById: vi.fn() }
        sut = new PluggyService(pluggyRepository, {} as any, {} as any, {} as any, {} as any, categoryRepository, {} as any, {} as any, {} as any, {} as any, {} as any)
    })

    it('recusa categoria de outra conta sem gravar', async () => {
        categoryRepository.findById.mockResolvedValue({ id: 'cat-b', userId: 'outro' })
        await expect(sut.updatePending('user-1', 'pend-1', { categoryId: 'cat-b' })).rejects.toMatchObject({ statusCode: 404 })
        expect(pluggyRepository.updatePending).not.toHaveBeenCalled()
    })

    it('aceita categoria da própria conta', async () => {
        categoryRepository.findById.mockResolvedValue({ id: 'cat-a', userId: 'user-1' })
        await sut.updatePending('user-1', 'pend-1', { categoryId: 'cat-a' })
        expect(pluggyRepository.updatePending).toHaveBeenCalledWith('pend-1', { categoryId: 'cat-a' })
    })
})
