import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluggyService } from '../pluggy.service'
import { AppError } from '../../errors/AppError'

const fetchAllTransactions = vi.fn()

vi.mock('pluggy-sdk', () => ({
    PluggyClient: vi.fn().mockImplementation(function (this: any) {
        this.fetchAllTransactions = fetchAllTransactions
    }),
}))

vi.mock('../../config/crypto', () => ({
    encrypt: (v: string) => v,
    decrypt: (v: string) => v,
}))

const HOUR = 60 * 60 * 1000

function connection(overrides: Record<string, any> = {}) {
    return {
        id: 'conn-1',
        userId: 'user-1',
        clientIdCiphertext: 'id',
        clientSecretCiphertext: 'secret',
        syncStartedAt: null,
        items: [
            {
                id: 'item-1',
                pluggyItemId: 'p-item-1',
                lastSyncedAt: null,
                syncFromDate: null,
                accountMappings: [{ id: 'map-1', pluggyAccountId: 'acc-1', cardId: 'card-1', paymentMethod: 'DEBIT' }],
            },
        ],
        ...overrides,
    }
}

describe('PluggyService.sync', () => {
    let pluggyRepository: any
    let transactionRepository: any
    let categoryRepository: any
    let userRepository: any
    let eventService: any
    let settingRepository: any
    let sut: PluggyService

    beforeEach(() => {
        vi.clearAllMocks()
        fetchAllTransactions.mockResolvedValue([])
        pluggyRepository = {
            findConnectionByUserId: vi.fn().mockResolvedValue(connection()),
            tryAcquireSyncLock: vi.fn().mockResolvedValue(true),
            releaseSyncLock: vi.fn().mockResolvedValue(undefined),
            findPendingByUserId: vi.fn().mockResolvedValue([]),
            findIdentityRegistry: vi.fn().mockResolvedValue([]),
            updateItemLastSyncedAt: vi.fn().mockResolvedValue({}),
            deletePendingByExternalIds: vi.fn(),
            updatePending: vi.fn(),
        }
        transactionRepository = { findAll: vi.fn().mockResolvedValue([]), findPendingBillsForMatching: vi.fn().mockResolvedValue([]), findIgnoredExternalIds: vi.fn().mockResolvedValue([]) }
        categoryRepository = {
            findAll: vi.fn().mockResolvedValue([]),
            create: vi.fn().mockImplementation(async (data: any) => ({ id: `cat-${data.type}`, ...data })),
            update: vi.fn(),
        }
        userRepository = { findById: vi.fn().mockResolvedValue({ id: 'user-1', familyId: null }) }
        eventService = { track: vi.fn(), trackSafe: vi.fn().mockResolvedValue(undefined) }
        settingRepository = { findByUserId: vi.fn().mockResolvedValue(null) }

        sut = new PluggyService(
            pluggyRepository,
            {} as any, // cardRepository
            transactionRepository,
            {} as any, // transactionImportService
            {} as any, // transactionService
            categoryRepository,
            userRepository,
            {} as any, // familyRepository
            { suggestMany: vi.fn().mockResolvedValue([]) } as any,
            eventService,
            settingRepository,
        )
    })

    it('compra em moeda estrangeira entra pelo valor cobrado em reais', async () => {
        // Caso real: Latam no Chile, CLP 52.470 cobrado como R$ 282,78.
        fetchAllTransactions.mockResolvedValueOnce([
            {
                id: 'tx-clp',
                date: '2026-10-06T13:26:00.000Z',
                description: 'LATAM.COM XP OTRAS SANTIAGO CL',
                descriptionRaw: 'LATAM.COM XP OTRAS SANTIAGO CL',
                amount: 52470,
                currencyCode: 'CLP',
                amountInAccountCurrency: 282.78,
                type: 'DEBIT',
                category: 'Airport and airlines',
            },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        transactionRepository.findManualTransferDuplicate = vi.fn().mockResolvedValue(null)
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.upsertPendingTransaction = vi.fn().mockResolvedValue({})
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }

        await sut.sync('user-1')

        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'tx-clp', amount: 282.78, type: 'EXPENSE' }))
    })

    it('busca 10 dias antes do último sync (o BB manda compra com dias de atraso) e pula o que a pessoa descartou', async () => {
        // Caso real: compras de 12/11 chegaram da Pluggy só em 17/11 às 21h17;
        // com 4 dias de folga a busca começava em 13/11 e elas nunca entravam.
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({
            items: [{ id: 'item-1', pluggyItemId: 'p', lastSyncedAt: new Date('2026-11-17T20:38:00Z'), syncFromDate: null, accountMappings: [{ id: 'map-c', pluggyAccountId: 'acc-c', cardId: 'card-bb', paymentMethod: 'CREDIT' }] }],
        }))
        fetchAllTransactions.mockResolvedValueOnce([
            { id: 'tx-google', date: '2026-11-12T15:45:00.000Z', description: 'DL*GOOGLE Google', amount: 35.99, type: 'DEBIT' },
            { id: 'tx-descartada', date: '2026-11-12T20:21:00.000Z', description: 'IFD*AGUIA FAST FOOD', amount: 55.21, type: 'DEBIT' },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        transactionRepository.findIgnoredExternalIds = vi.fn().mockResolvedValue(['tx-descartada'])
        transactionRepository.findManualTransferDuplicate = vi.fn().mockResolvedValue(null)
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.upsertPendingTransaction = vi.fn().mockResolvedValue({})
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }

        await sut.sync('user-1')

        expect(fetchAllTransactions).toHaveBeenCalledWith('acc-c', { dateFrom: '2026-11-07' })
        expect(transactionRepository.findIgnoredExternalIds).toHaveBeenCalledWith('user-1', ['tx-google', 'tx-descartada'])
        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledTimes(1)
        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'tx-google' }))
    })

    it('"PGTO. CASH" do BB num cartão só-crédito não vira receita (espelho do pagamento da fatura)', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({
            items: [{ id: 'item-1', pluggyItemId: 'p', lastSyncedAt: null, syncFromDate: null, accountMappings: [{ id: 'map-c', pluggyAccountId: 'acc-c', cardId: 'card-c', paymentMethod: null }] }],
        }))
        fetchAllTransactions.mockResolvedValueOnce([
            { id: 'echo', date: '2026-11-04T03:00:00.000Z', description: 'PGTO. CASH AG.     1234 000123400 200100', amount: -2418.26, currencyCode: 'BRL', type: 'CREDIT', category: 'Transfer - Cash', creditCardMetadata: { billForecastDate: '2026-12' } },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue(['echo'])
        pluggyRepository.upsertPendingTransaction = vi.fn()
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }

        await sut.sync('user-1')

        expect(pluggyRepository.upsertPendingTransaction).not.toHaveBeenCalled()
        // Já estava na fila de antes da correção: sai dela.
        expect(pluggyRepository.deletePendingByExternalIds).toHaveBeenCalledWith(['echo'])
    })

    it('entrada no cartão que não é pagamento vira Estorno na fila; depois liga estornos às compras', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({
            items: [{ id: 'item-1', pluggyItemId: 'p', lastSyncedAt: null, syncFromDate: null, accountMappings: [{ id: 'map-c', pluggyAccountId: 'acc-c', cardId: 'card-c', paymentMethod: null }] }],
        }))
        fetchAllTransactions.mockResolvedValueOnce([
            { id: 'shein', date: '2026-03-06T03:00:00.000Z', description: 'SHEIN  *SOFIOLI CALCADOSao Paulo     BR', amount: -167.28, currencyCode: 'BRL', type: 'CREDIT', category: 'Shopping', creditCardMetadata: {} },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        transactionRepository.findManualTransferDuplicate = vi.fn().mockResolvedValue(null)
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.upsertPendingTransaction = vi.fn().mockResolvedValue({})
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }
        const refundService = { ensureRefundCategory: vi.fn().mockResolvedValue('cat-estorno'), linkRefunds: vi.fn().mockResolvedValue(0) }
        ;(sut as any).refundService = refundService

        await sut.sync('user-1')

        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'shein', type: 'INCOME', categoryId: 'cat-estorno' }))
        expect(refundService.linkRefunds).toHaveBeenCalledWith('user-1')
    })

    it('PIX recebido na conta não é estorno', async () => {
        fetchAllTransactions.mockResolvedValueOnce([
            { id: 'pix', date: '2026-11-04T03:00:00.000Z', description: 'PIX - RECEBIDO 04/11 MARIANA PENHA', amount: 200, currencyCode: 'BRL', type: 'CREDIT', category: 'Transfer - PIX' },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        transactionRepository.findManualTransferDuplicate = vi.fn().mockResolvedValue(null)
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.upsertPendingTransaction = vi.fn().mockResolvedValue({})
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }
        const refundService = { ensureRefundCategory: vi.fn(), linkRefunds: vi.fn() }
        ;(sut as any).refundService = refundService

        await sut.sync('user-1')

        expect(refundService.ensureRefundCategory).not.toHaveBeenCalled()
        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'pix', categoryId: null }))
    })

    it('débito na conta que é o pagamento de uma pendência pergunta se é ela (Produto caixa × PREV CAIXA)', async () => {
        fetchAllTransactions.mockResolvedValueOnce([
            { id: 'prev', date: '2026-11-09T12:00:00.000Z', description: 'PREV CAIXA', amount: -150, currencyCode: 'BRL', type: 'DEBIT', category: 'Insurance' },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        transactionRepository.findManualTransferDuplicate = vi.fn().mockResolvedValue(null)
        transactionRepository.findPendingBillsForMatching = vi.fn().mockResolvedValue([
            { id: 'bill-caixa', description: 'Produto caixa', amount: 150, date: new Date(2026, 10, 9, 12), type: 'EXPENSE', cardId: 'card-1', categoryId: null, dismissedPaymentMatchIds: [] },
            { id: 'bill-outro', description: 'Condomínio', amount: 150, date: new Date(2026, 10, 9, 12), type: 'EXPENSE', cardId: 'card-outro', categoryId: null, dismissedPaymentMatchIds: [] },
        ])
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.upsertPendingTransaction = vi.fn().mockResolvedValue({})
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }

        await sut.sync('user-1')

        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'prev', matchedManualTransactionId: 'bill-caixa' }))
    })

    it('compra no cartão de crédito nunca é sugerida como pagamento de pendência', async () => {
        pluggyRepository.findConnectionByUserId.mockResolvedValue(connection({
            items: [{ id: 'item-1', pluggyItemId: 'p', lastSyncedAt: null, syncFromDate: null, accountMappings: [{ id: 'map-c', pluggyAccountId: 'acc-c', cardId: 'card-1', paymentMethod: 'CREDIT' }] }],
        }))
        fetchAllTransactions.mockResolvedValueOnce([
            { id: 'compra', date: '2026-11-09T12:00:00.000Z', description: 'PREV CAIXA', amount: 150, currencyCode: 'BRL', type: 'DEBIT', category: 'Insurance' },
        ])
        transactionRepository.findExistingExternalIds = vi.fn().mockResolvedValue([])
        transactionRepository.findManualTransferDuplicate = vi.fn().mockResolvedValue(null)
        transactionRepository.findPendingBillsForMatching = vi.fn().mockResolvedValue([
            { id: 'bill-caixa', description: 'Produto caixa', amount: 150, date: new Date(2026, 10, 9, 12), type: 'EXPENSE', cardId: 'card-1', categoryId: null, dismissedPaymentMatchIds: [] },
        ])
        pluggyRepository.findExistingPendingExternalIds = vi.fn().mockResolvedValue([])
        pluggyRepository.upsertPendingTransaction = vi.fn().mockResolvedValue({})
        ;(sut as any).categorizationService = { suggestMany: vi.fn().mockResolvedValue([{ suggestion: null, suggestedDescription: null }]), recordRuleHits: vi.fn() }

        await sut.sync('user-1')

        expect(pluggyRepository.upsertPendingTransaction).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'compra', matchedManualTransactionId: undefined }))
    })

    it('sincroniza o banco (saldo/fatura) de cada conta e dá baixa nas faturas pagas no fim', async () => {
        const bankSync = { syncAccount: vi.fn().mockResolvedValue({}), settlePaidInvoices: vi.fn().mockResolvedValue(0) }
        ;(sut as any).bankSyncService = bankSync

        await sut.sync('user-1')

        expect(bankSync.syncAccount).toHaveBeenCalledWith('user-1', expect.objectContaining({ id: 'map-1', pluggyAccountId: 'acc-1', invoicesReconciledAt: null }), expect.anything())
        expect(bankSync.settlePaidInvoices).toHaveBeenCalledWith('user-1')
    })

    it('falha falando com o banco (fatura/limite) não derruba o sync das transações', async () => {
        ;(sut as any).bankSyncService = { syncAccount: vi.fn().mockRejectedValue(new Error('Pluggy fora')), settlePaidInvoices: vi.fn().mockRejectedValue(new Error('db')) }
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

        const result = await sut.sync('user-1')

        expect(result).toMatchObject({ created: 0 })
        expect(pluggyRepository.updateItemLastSyncedAt).toHaveBeenCalled()
        spy.mockRestore()
    })

    describe('automático', () => {
        it('NO_CONNECTION quando não há conexão (sem erro)', async () => {
            pluggyRepository.findConnectionByUserId.mockResolvedValueOnce(null)

            expect(await sut.sync('user-1', { auto: true })).toEqual({ skipped: true, reason: 'NO_CONNECTION', created: 0 })
            expect(pluggyRepository.tryAcquireSyncLock).not.toHaveBeenCalled()
        })

        it('NO_CONNECTION quando nenhum item tem conta mapeada', async () => {
            pluggyRepository.findConnectionByUserId.mockResolvedValueOnce(connection({ items: [{ id: 'i', lastSyncedAt: null, accountMappings: [] }] }))

            expect(await sut.sync('user-1', { auto: true })).toMatchObject({ skipped: true, reason: 'NO_CONNECTION' })
        })

        it('RECENT quando algum item sincronizou há menos de 6h (usa o mais recente)', async () => {
            const base = connection()
            pluggyRepository.findConnectionByUserId.mockResolvedValueOnce({
                ...base,
                items: [
                    { ...base.items[0], lastSyncedAt: new Date(Date.now() - 30 * HOUR) },
                    { ...base.items[0], id: 'item-2', lastSyncedAt: new Date(Date.now() - 2 * HOUR) },
                ],
            })

            expect(await sut.sync('user-1', { auto: true })).toEqual({ skipped: true, reason: 'RECENT', created: 0 })
            expect(pluggyRepository.tryAcquireSyncLock).not.toHaveBeenCalled()
            expect(eventService.trackSafe).toHaveBeenCalledWith('user-1', 'pluggy_sync_skipped', { auto: true, reason: 'RECENT' })
        })

        it('IN_PROGRESS quando a trava está com outro sync', async () => {
            pluggyRepository.tryAcquireSyncLock.mockResolvedValueOnce(false)

            expect(await sut.sync('user-1', { auto: true })).toEqual({ skipped: true, reason: 'IN_PROGRESS', created: 0 })
            expect(pluggyRepository.releaseSyncLock).not.toHaveBeenCalled()
        })

        it('considera trava abandonada depois de 30 min', async () => {
            await sut.sync('user-1', { auto: true })

            const [, now, staleBefore] = pluggyRepository.tryAcquireSyncLock.mock.calls[0]
            expect(now.getTime() - staleBefore.getTime()).toBe(30 * 60 * 1000)
        })

        it('roda quando o último sync foi há mais de 6h, solta a trava e registra o evento', async () => {
            const base = connection()
            pluggyRepository.findConnectionByUserId.mockResolvedValueOnce({
                ...base,
                items: [{ ...base.items[0], lastSyncedAt: new Date(Date.now() - 7 * HOUR) }],
            })

            const result = await sut.sync('user-1', { auto: true })

            expect(result).toEqual({ created: 0, skipped: false, skippedCount: 0, autoConfirmedCount: 0 })
            expect(fetchAllTransactions).toHaveBeenCalled()
            const [, startedAt] = pluggyRepository.tryAcquireSyncLock.mock.calls[0]
            expect(pluggyRepository.releaseSyncLock).toHaveBeenCalledWith('conn-1', startedAt)
            expect(eventService.trackSafe).toHaveBeenCalledWith('user-1', 'pluggy_sync_completed', { auto: true, created: 0, autoConfirmed: 0 })
        })

        it('FAILED (200) quando o sync quebra — registra pluggy_sync_failed e solta a trava', async () => {
            fetchAllTransactions.mockRejectedValueOnce(new Error('Pluggy fora do ar'))
            vi.spyOn(console, 'error').mockImplementation(() => undefined)

            const result = await sut.sync('user-1', { auto: true })

            expect(result).toEqual({ skipped: true, reason: 'FAILED', created: 0 })
            expect(eventService.trackSafe).toHaveBeenCalledWith('user-1', 'pluggy_sync_failed', { auto: true })
            expect(pluggyRepository.releaseSyncLock).toHaveBeenCalled()
        })
    })

    describe('manual', () => {
        it('mantém o erro 404 sem conexão', async () => {
            pluggyRepository.findConnectionByUserId.mockResolvedValueOnce(null)

            await expect(sut.sync('user-1')).rejects.toThrow(AppError)
        })

        it('ignora o intervalo de 6h, mas respeita a trava', async () => {
            const base = connection()
            pluggyRepository.findConnectionByUserId.mockResolvedValue({
                ...base,
                items: [{ ...base.items[0], lastSyncedAt: new Date(Date.now() - HOUR) }],
            })

            expect(await sut.sync('user-1')).toEqual({ created: 0, skipped: false, skippedCount: 0, autoConfirmedCount: 0 })

            pluggyRepository.tryAcquireSyncLock.mockResolvedValueOnce(false)
            expect(await sut.sync('user-1')).toEqual({ skipped: true, reason: 'IN_PROGRESS', created: 0 })
        })

        it('propaga o erro (e solta a trava) quando falha', async () => {
            fetchAllTransactions.mockRejectedValueOnce(new Error('boom'))

            await expect(sut.sync('user-1')).rejects.toThrow('boom')
            expect(pluggyRepository.releaseSyncLock).toHaveBeenCalled()
            expect(eventService.trackSafe).toHaveBeenCalledWith('user-1', 'pluggy_sync_failed', { auto: false })
        })
    })

    describe('sincronização direta', () => {
        const pending = (id: string, overrides: Record<string, any> = {}) => ({
            id,
            externalId: `ext-${id}`,
            type: 'EXPENSE',
            amount: 25,
            date: new Date('2026-11-05T12:00:00Z'),
            include: true,
            categoryId: null,
            matchedInvoiceCardId: null,
            invoicePaymentDecision: null,
            matchedManualTransactionId: null,
            duplicateDecision: null,
            matchedTransferCardId: null,
            accountMapping: { cardId: 'card-1', paymentMethod: 'DEBIT', itemId: 'item-1' },
            ...overrides,
        })

        it('desligada (padrão): nada é confirmado sozinho', async () => {
            const confirm = vi.spyOn(sut, 'confirmPending')

            const result = await sut.sync('user-1')

            expect(confirm).not.toHaveBeenCalled()
            expect(result).toMatchObject({ autoConfirmedCount: 0 })
        })

        it('ligada: confirma o que não depende de decisão e deixa o resto na revisão', async () => {
            settingRepository.findByUserId.mockResolvedValue({ pluggyDirectSync: true })
            pluggyRepository.findPendingByUserId.mockResolvedValue([
                pending('comum'),
                pending('com-categoria', { categoryId: 'cat-mercado' }),
                pending('fatura-sem-resposta', { matchedInvoiceCardId: 'card-2' }),
                pending('duplicata-sem-resposta', { matchedManualTransactionId: 'tx-1' }),
                pending('nao-incluida', { include: false }),
            ])
            const confirm = vi.spyOn(sut, 'confirmPending').mockResolvedValue({
                createdCount: 2, settledCount: 0, linkedCount: 0, skippedCount: 0, createdExternalIds: [], rowErrors: [],
            })

            const result = await sut.sync('user-1')

            expect(confirm).toHaveBeenCalledWith('user-1', ['comum', 'com-categoria'])
            expect(result).toMatchObject({ autoConfirmedCount: 2 })
        })

        it('uma falha na confirmação automática não derruba a sincronização', async () => {
            settingRepository.findByUserId.mockResolvedValue({ pluggyDirectSync: true })
            pluggyRepository.findPendingByUserId.mockResolvedValue([pending('comum')])
            vi.spyOn(sut, 'confirmPending').mockRejectedValue(new Error('banco caiu'))
            vi.spyOn(console, 'error').mockImplementation(() => undefined)

            expect(await sut.sync('user-1')).toMatchObject({ skipped: false, autoConfirmedCount: 0 })
            expect(pluggyRepository.releaseSyncLock).toHaveBeenCalled()
        })
    })
})

describe('PluggyService.confirmPending — sem categoria', () => {
    it('confirma linha incluída sem categoria (vai pra caixa de entrada) e marca a origem das sugestões aceitas', async () => {
        const mapping = { cardId: 'card-1', paymentMethod: 'DEBIT', itemId: 'item-1' }
        const row = (id: string, categoryId: string | null, suggestedCategoryId: string | null) => ({
            id,
            externalId: `ext-${id}`,
            date: new Date('2026-10-10'),
            amount: 10,
            type: 'EXPENSE',
            originalDescription: 'PADARIA',
            description: 'Padaria',
            categoryId,
            suggestedCategoryId,
            include: true,
            invoicePaymentDecision: null,
            duplicateDecision: null,
            accountMapping: mapping,
        })
        const pluggyRepository: any = {
            findPendingByIds: vi.fn().mockResolvedValue([row('a', null, null), row('b', 'food', 'food'), row('c', 'market', 'food')]),
            deletePendingByIds: vi.fn(),
        }
        const transactionImportService: any = {
            confirm: vi.fn().mockResolvedValue({ createdCount: 3, settledCount: 0, skippedCount: 0, createdExternalIds: ['ext-a', 'ext-b', 'ext-c'], rowErrors: [] }),
        }
        const sut = new PluggyService(pluggyRepository, {} as any, {} as any, transactionImportService, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any)

        const result = await sut.confirmPending('user-1', ['a', 'b', 'c'])

        expect(result.createdCount).toBe(3)
        const rows = transactionImportService.confirm.mock.calls[0][3]
        expect(rows.map((r: any) => [r.externalId, r.categoryId, r.categorizedBy])).toEqual([
            ['ext-a', null, undefined],
            ['ext-b', 'food', 'PLUGGY'],
            ['ext-c', 'market', 'MANUAL'],
        ])
        expect(pluggyRepository.deletePendingByIds).toHaveBeenCalledWith(['a', 'b', 'c'])
    })

    it('linha desmarcada sai da fila e fica guardada como descartada (o sync não traz de volta)', async () => {
        const mapping = { cardId: 'card-1', paymentMethod: 'DEBIT', itemId: 'item-1' }
        const row = (id: string, include: boolean) => ({
            id, externalId: `ext-${id}`, date: new Date('2026-10-10'), amount: 10, type: 'EXPENSE', originalDescription: 'PADARIA',
            description: 'Padaria', categoryId: 'food', suggestedCategoryId: 'food', include, invoicePaymentDecision: null, duplicateDecision: null, accountMapping: mapping,
        })
        const pluggyRepository: any = { findPendingByIds: vi.fn().mockResolvedValue([row('a', true), row('b', false)]), deletePendingByIds: vi.fn() }
        const transactionRepository: any = { ignoreExternalIds: vi.fn() }
        const transactionImportService: any = {
            confirm: vi.fn().mockResolvedValue({ createdCount: 1, settledCount: 0, skippedCount: 0, createdExternalIds: ['ext-a'], rowErrors: [] }),
        }
        const sut = new PluggyService(pluggyRepository, {} as any, transactionRepository, transactionImportService, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any)

        await sut.confirmPending('user-1', ['a', 'b'])

        expect(transactionRepository.ignoreExternalIds).toHaveBeenCalledWith('user-1', ['ext-b'])
        expect(pluggyRepository.deletePendingByIds).toHaveBeenCalledWith(expect.arrayContaining(['a', 'b']))
    })
})

describe('SyncPluggyController', () => {
    it('sincroniza a conexão do usuário que fez login, mesmo na conta do casal', async () => {
        const { SyncPluggyController } = await import('../../controllers/pluggy.controller')
        const pluggyService: any = { sync: vi.fn().mockResolvedValue({ skipped: true, reason: 'RECENT', created: 0 }) }

        const response = await new SyncPluggyController(pluggyService).handle({ userId: 'couple-1', baseUserId: 'user-1', query: { auto: 'true' } })

        expect(pluggyService.sync).toHaveBeenCalledWith('user-1', { auto: true })
        expect(response).toEqual({ statusCode: 200, body: { skipped: true, reason: 'RECENT', created: 0 } })

        await new SyncPluggyController(pluggyService).handle({ userId: 'user-1', baseUserId: 'user-1', query: {} })
        expect(pluggyService.sync).toHaveBeenLastCalledWith('user-1', { auto: false })
    })
})
