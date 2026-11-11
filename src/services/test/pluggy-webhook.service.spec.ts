import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluggyWebhookService } from '../pluggy-webhook.service'
import { hashWebhookSecret, webhookSecretMatches, pluggyWebhookUrl } from '../../utils/pluggy-webhook'

function connection(overrides: Record<string, any> = {}) {
    return {
        id: 'conn-1',
        userId: 'user-1',
        webhookId: 'wh-1',
        webhookSecretHash: hashWebhookSecret('s3cret'),
        items: [{ id: 'item-1', pluggyItemId: 'p-item-1', accountMappings: [] }],
        ...overrides,
    }
}

describe('utils/pluggy-webhook', () => {
    it('confere o segredo pelo hash e recusa vazio/ausente', () => {
        const hash = hashWebhookSecret('abc')
        expect(webhookSecretMatches('abc', hash)).toBe(true)
        expect(webhookSecretMatches('abd', hash)).toBe(false)
        expect(webhookSecretMatches(undefined, hash)).toBe(false)
        expect(webhookSecretMatches('abc', null)).toBe(false)
        expect(webhookSecretMatches(['abc'], hash)).toBe(false)
    })

    it('monta a URL sem barra dobrada', () => {
        expect(pluggyWebhookUrl('https://api.test/', 'c1')).toBe('https://api.test/webhooks/pluggy/c1')
    })
})

describe('PluggyWebhookService.receive', () => {
    let pluggyRepository: any
    let pluggyService: any
    let notificationService: any
    let sut: PluggyWebhookService

    beforeEach(() => {
        pluggyRepository = {
            findConnectionById: vi.fn().mockResolvedValue(connection()),
            markBankNotifyPending: vi.fn().mockResolvedValue(undefined),
        }
        pluggyService = { sync: vi.fn().mockResolvedValue({ skipped: false, created: 3, skippedCount: 0, autoConfirmedCount: 0 }) }
        notificationService = { notifyBankTransactions: vi.fn().mockResolvedValue(true) }
        sut = new PluggyWebhookService(pluggyRepository, pluggyService, notificationService)
    })

    const updated = { event: 'item/updated', itemId: 'p-item-1', eventId: 'e1', id: 'p-item-1' }

    it('conexão desconhecida → 404, sem sincronizar', async () => {
        pluggyRepository.findConnectionById.mockResolvedValue(null)
        expect((await sut.receive('nope', 's3cret', updated)).statusCode).toBe(404)
        expect(pluggyService.sync).not.toHaveBeenCalled()
    })

    it('segredo errado ou ausente → 401, sem sincronizar', async () => {
        expect((await sut.receive('conn-1', 'outro', updated)).statusCode).toBe(401)
        expect((await sut.receive('conn-1', undefined, updated)).statusCode).toBe(401)
        expect(pluggyService.sync).not.toHaveBeenCalled()
    })

    it('outro evento ou item que não está no app → 200 e ignora', async () => {
        expect((await sut.receive('conn-1', 's3cret', { event: 'item/error', itemId: 'p-item-1' })).statusCode).toBe(200)
        expect((await sut.receive('conn-1', 's3cret', { event: 'item/updated', itemId: 'outro-item' })).statusCode).toBe(200)
        expect(pluggyService.sync).not.toHaveBeenCalled()
    })

    it('item/updated de um item ligado → 202 na hora; sincroniza, marca e avisa em segundo plano', async () => {
        const receipt = await sut.receive('conn-1', 's3cret', updated)
        expect(receipt.statusCode).toBe(202)
        await receipt.processing

        expect(pluggyService.sync).toHaveBeenCalledWith('user-1', { source: 'webhook' })
        expect(pluggyRepository.markBankNotifyPending).toHaveBeenCalledWith('conn-1', expect.any(Date))
        expect(notificationService.notifyBankTransactions).toHaveBeenCalledWith('user-1', expect.any(Date))
    })

    it('sync sem nada novo não marca (mas ainda tenta avisar o que ficou pendente de antes)', async () => {
        pluggyService.sync.mockResolvedValue({ skipped: false, created: 0, skippedCount: 4, autoConfirmedCount: 0 })
        const receipt = await sut.receive('conn-1', 's3cret', updated)
        await receipt.processing
        expect(pluggyRepository.markBankNotifyPending).not.toHaveBeenCalled()
        expect(notificationService.notifyBankTransactions).toHaveBeenCalled()
    })

    it('falha no fundo não vaza (resposta já saiu)', async () => {
        pluggyService.sync.mockRejectedValue(new Error('boom'))
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        const receipt = await sut.receive('conn-1', 's3cret', updated)
        await expect(receipt.processing).resolves.toBeUndefined()
        spy.mockRestore()
    })
})
