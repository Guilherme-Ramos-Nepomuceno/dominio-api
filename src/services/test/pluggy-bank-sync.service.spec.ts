import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluggyBankSyncService } from '../pluggy-bank-sync.service'

const utc = (d: string) => new Date(`${d}T00:00:00.000Z`)

function makeRepository() {
    return {
        updateMappingSnapshot: vi.fn(),
        markMappingReconciled: vi.fn(),
        updateCardFromBank: vi.fn(),
        upsertBankInvoice: vi.fn(async (data: any) => ({ id: `inv-${data.pluggyBillId}`, ...data })),
        findInvoiceIdsByBillIds: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, `inv-${id}`]))),
        findTransactionsByExternalIds: vi.fn(async () => [] as any[]),
        findOldestTransactionDate: vi.fn(async () => new Date(2026, 5, 1)),
        updateTransaction: vi.fn(),
        settlePaidInvoices: vi.fn(async () => 3),
        findMappingSummariesByCardIds: vi.fn(async () => [] as any[]),
        sumPendingByBillId: vi.fn(async () => 0),
        sumRegisteredByInvoiceId: vi.fn(async () => 0),
        cardHasBankCredit: vi.fn(async () => true),
        sumManualByInvoiceId: vi.fn(async () => 0),
        findBankCardRows: vi.fn(async () => [] as any[]),
        sumPendingForOpenCycle: vi.fn(async () => 0),
    }
}

describe('PluggyBankSyncService', () => {
    let repository: ReturnType<typeof makeRepository>
    let invoiceService: any
    let client: any
    let sut: PluggyBankSyncService
    const now = new Date(2026, 10, 9, 12)
    const mapping = { id: 'map-1', pluggyAccountId: 'acc-1', cardId: 'card-1', paymentMethod: 'CREDIT' as const, invoicesReconciledAt: null }

    beforeEach(() => {
        repository = makeRepository()
        invoiceService = { resolveInvoiceIdForDate: vi.fn(async () => 'inv-open') }
        client = {
            fetchAccount: vi.fn(async () => ({
                type: 'CREDIT',
                balance: 2051,
                creditData: { creditLimit: 3000, availableCreditLimit: 949, minimumPayment: 362.74, balanceDueDate: utc('2026-11-16') },
            })),
            fetchCreditCardBills: vi.fn(async () => ({
                total: 2,
                totalPages: 1,
                results: [
                    { id: 'out', billClosingDate: utc('2026-10-05'), dueDate: utc('2026-10-16'), totalAmount: 2446.71, minimumPaymentAmount: 400, payments: [{ amount: 2446.71 }] },
                    { id: 'nov', billClosingDate: utc('2026-11-04'), dueDate: utc('2026-11-16'), totalAmount: 2418.26, minimumPaymentAmount: 362.74, payments: [] },
                ],
            })),
            fetchAllTransactions: vi.fn(async () => [] as any[]),
        }
        sut = new PluggyBankSyncService(repository as any, invoiceService)
    })

    it('grava o retrato da conta e iguala o cadastro do cartão ao banco', async () => {
        await sut.syncAccount('user-1', mapping, client, now)

        expect(repository.updateMappingSnapshot).toHaveBeenCalledWith('map-1', expect.objectContaining({
            accountType: 'CREDIT', bankBalance: 2051, creditLimit: 3000, availableCreditLimit: 949, minimumPayment: 362.74,
        }))
        expect(repository.updateCardFromBank).toHaveBeenCalledWith('card-1', { limit: 3000, closingDate: 4, dueDate: 16 })
    })

    it('cria uma fatura do app por fatura do banco, com total e quitação do banco', async () => {
        await sut.syncAccount('user-1', mapping, client, now)

        const calls = repository.upsertBankInvoice.mock.calls.map((c: any) => c[0])
        expect(calls.map((c: any) => [c.pluggyBillId, c.year, c.month, c.bankTotal, c.bankPaid])).toEqual([
            ['out', 2026, 10, 2446.71, true],
            ['nov', 2026, 11, 2418.26, false],
        ])
    })

    it('põe a compra na fatura do banco pelo billId; sem billId, cai pelo fechamento', async () => {
        client.fetchAllTransactions.mockResolvedValue([
            { id: 'p1', amount: 100, currencyCode: 'BRL', creditCardMetadata: { billId: 'out' } },
            { id: 'p2', amount: 50, currencyCode: 'BRL', creditCardMetadata: {} },
        ])
        repository.findTransactionsByExternalIds.mockResolvedValue([
            { id: 't1', externalId: 'p1', cardId: 'card-1', amount: 100, type: 'EXPENSE', status: 'PENDING', date: new Date(2026, 9, 1), invoiceId: 'inv-errada' },
            { id: 't2', externalId: 'p2', cardId: 'card-1', amount: 50, type: 'EXPENSE', status: 'PENDING', date: new Date(2026, 10, 6), invoiceId: 'inv-open' },
        ])

        const result = await sut.syncAccount('user-1', mapping, client, now)

        expect(repository.updateTransaction).toHaveBeenCalledTimes(1)
        expect(repository.updateTransaction).toHaveBeenCalledWith('t1', { invoiceId: 'inv-out' })
        expect(result.transactionsMoved).toBe(1)
    })

    it('corrige compra em moeda estrangeira gravada sem conversão (CLP 52.470 → R$ 282,78)', async () => {
        client.fetchAllTransactions.mockResolvedValue([
            { id: 'latam', amount: 52470, currencyCode: 'CLP', amountInAccountCurrency: 282.78, creditCardMetadata: { billId: 'nov' } },
        ])
        repository.findTransactionsByExternalIds.mockResolvedValue([
            { id: 't1', externalId: 'latam', cardId: 'card-1', amount: 52470, type: 'EXPENSE', status: 'PAID', date: new Date(2026, 9, 6), invoiceId: 'inv-nov' },
        ])

        const result = await sut.syncAccount('user-1', mapping, client, now)

        expect(repository.updateTransaction).toHaveBeenCalledWith('t1', { amount: 282.78 })
        expect(result.amountsFixed).toBe(1)
    })

    it('não mexe no valor que a pessoa editou à mão (nem bruto, nem convertido)', async () => {
        client.fetchAllTransactions.mockResolvedValue([
            { id: 'latam', amount: 52470, currencyCode: 'CLP', amountInAccountCurrency: 282.78, creditCardMetadata: { billId: 'nov' } },
        ])
        repository.findTransactionsByExternalIds.mockResolvedValue([
            { id: 't1', externalId: 'latam', cardId: 'card-1', amount: 141.39, type: 'EXPENSE', status: 'PAID', date: new Date(2026, 9, 6), invoiceId: 'inv-nov' },
        ])

        await sut.syncAccount('user-1', mapping, client, now)

        expect(repository.updateTransaction).not.toHaveBeenCalled()
    })

    it('registro que a pessoa moveu pra outro cartão fica onde está', async () => {
        client.fetchAllTransactions.mockResolvedValue([{ id: 'p1', amount: 10, currencyCode: 'BRL', creditCardMetadata: { billId: 'out' } }])
        repository.findTransactionsByExternalIds.mockResolvedValue([
            { id: 't1', externalId: 'p1', cardId: 'outro-cartao', amount: 10, type: 'EXPENSE', status: 'PAID', date: new Date(2026, 9, 1), invoiceId: null },
        ])

        await sut.syncAccount('user-1', mapping, client, now)

        expect(repository.updateTransaction).not.toHaveBeenCalled()
    })

    it('primeira vez reconcilia o histórico inteiro; depois só a janela recente', async () => {
        await sut.syncAccount('user-1', mapping, client, now)
        expect(client.fetchAllTransactions.mock.calls[0][1].dateFrom).toBe(new Date(2026, 5, 1).toISOString().slice(0, 10))
        expect(repository.markMappingReconciled).toHaveBeenCalledWith('map-1', now)

        client.fetchAllTransactions.mockClear()
        repository.markMappingReconciled.mockClear()
        await sut.syncAccount('user-1', { ...mapping, invoicesReconciledAt: new Date(2026, 10, 1) }, client, now)
        expect(client.fetchAllTransactions.mock.calls[0][1].dateFrom).toBe(new Date(now.getTime() - 75 * 86400000).toISOString().slice(0, 10))
        expect(repository.markMappingReconciled).not.toHaveBeenCalled()
    })

    it('conta corrente: só guarda o saldo, sem fatura', async () => {
        client.fetchAccount.mockResolvedValue({ type: 'BANK', balance: -156.09, creditData: null })

        const result = await sut.syncAccount('user-1', { ...mapping, paymentMethod: 'DEBIT' }, client, now)

        expect(repository.updateMappingSnapshot).toHaveBeenCalledWith('map-1', expect.objectContaining({ accountType: 'BANK', bankBalance: -156.09 }))
        expect(client.fetchCreditCardBills).not.toHaveBeenCalled()
        expect(repository.updateCardFromBank).not.toHaveBeenCalled()
        expect(result.invoicesUpserted).toBe(0)
    })

    it('resumo da fatura: banco − registrado − aguardando revisão = não registrado', async () => {
        repository.sumRegisteredByInvoiceId.mockResolvedValue(1112.26)
        repository.sumPendingByBillId.mockResolvedValue(100)

        const summary = await sut.getInvoiceBankSummary({
            id: 'inv-out', pluggyBillId: 'out', bankTotal: '2446.71', bankPaidAmount: '2446.71', bankMinimumPayment: null, bankPaid: true, bankSyncedAt: now,
        })

        expect(summary).toMatchObject({ total: 2446.71, paid: true, registered: 1112.26, awaitingReview: 100, unregistered: 1234.45 })
    })

    it('fatura sem vínculo com o banco não tem resumo', async () => {
        const summary = await sut.getInvoiceBankSummary({ id: 'x', pluggyBillId: null, bankTotal: null, bankPaidAmount: null, bankMinimumPayment: null, bankPaid: false, bankSyncedAt: null })
        expect(summary).toBeNull()
    })

    it('dados do cartão: soma corrente + poupança no mesmo cartão e expõe o crédito', async () => {
        const at = new Date(2026, 10, 9)
        repository.findMappingSummariesByCardIds.mockResolvedValue([
            { cardId: 'c', paymentMethod: 'DEBIT', accountType: 'BANK', bankBalance: 10, creditLimit: null, availableCreditLimit: null, minimumPayment: null, balanceDueDate: null, bankSyncedAt: at },
            { cardId: 'c', paymentMethod: null, accountType: 'BANK', bankBalance: 5.5, creditLimit: null, availableCreditLimit: null, minimumPayment: null, balanceDueDate: null, bankSyncedAt: at },
            { cardId: 'c', paymentMethod: 'CREDIT', accountType: 'CREDIT', bankBalance: 222.21, creditLimit: 950, availableCreditLimit: 727.79, minimumPayment: 0, balanceDueDate: at, bankSyncedAt: at },
            { cardId: 'nunca', paymentMethod: 'CREDIT', accountType: null, bankBalance: null, creditLimit: null, availableCreditLimit: null, minimumPayment: null, balanceDueDate: null, bankSyncedAt: null },
        ])

        const data = await sut.getCardBankData(['c', 'nunca'])

        expect(data.get('c')!.account!.balance).toBe(15.5)
        expect(data.get('c')!.credit).toMatchObject({ used: 222.21, limit: 950, available: 727.79 })
        expect(data.has('nunca')).toBe(false)
    })

    it('dados do banco e cartões com crédito ligado saem da mesma consulta', async () => {
        const at = new Date(2026, 10, 9)
        repository.findMappingSummariesByCardIds.mockResolvedValue([
            { cardId: 'conta', paymentMethod: 'DEBIT', accountType: 'BANK', bankBalance: 10, creditLimit: null, availableCreditLimit: null, minimumPayment: null, balanceDueDate: null, bankSyncedAt: at },
            // Mapeado como crédito mas nunca sincronizado: sem dados, mas é crédito do banco.
            { cardId: 'nunca', paymentMethod: 'CREDIT', accountType: null, bankBalance: null, creditLimit: null, availableCreditLimit: null, minimumPayment: null, balanceDueDate: null, bankSyncedAt: null },
            { cardId: 'cartao', paymentMethod: null, accountType: 'CREDIT', bankBalance: 50, creditLimit: 900, availableCreditLimit: 850, minimumPayment: 0, balanceDueDate: at, bankSyncedAt: at },
        ])

        const info = await sut.getCardsBankInfo(['conta', 'nunca', 'cartao'])

        expect(repository.findMappingSummariesByCardIds).toHaveBeenCalledTimes(1)
        expect([...info.bankCreditCardIds].sort()).toEqual(['cartao', 'nunca'])
        expect(info.byCard.get('conta')!.account!.balance).toBe(10)
        expect(info.byCard.get('cartao')!.credit).toMatchObject({ used: 50, limit: 900 })
        expect(info.byCard.has('nunca')).toBe(false)
    })

    describe('getOpenInvoice', () => {
        const openInvoice = { id: 'inv-dez', year: 2026, month: 12, closingDate: new Date(2026, 11, 1), dueDate: new Date(2026, 11, 8), pluggyBillId: null }

        beforeEach(() => {
            invoiceService.resolveInvoiceForDate = vi.fn(async () => openInvoice)
        })

        it('ligado ao banco: soma o que veio do banco e a fila do ciclo; manual fica de fora', async () => {
            repository.sumRegisteredByInvoiceId.mockResolvedValue(718.38)
            repository.sumManualByInvoiceId.mockResolvedValue(64.28)
            repository.sumPendingForOpenCycle.mockResolvedValue(20)

            const result = await sut.getOpenInvoice('card-1', true, new Date(2026, 10, 14, 12))

            expect(invoiceService.resolveInvoiceForDate).toHaveBeenCalledWith('card-1', new Date(2026, 10, 14, 12))
            expect(repository.sumPendingForOpenCycle).toHaveBeenCalledWith('card-1', null, new Date(2026, 10, 1))
            expect(result).toEqual({
                year: 2026, month: 12, closingDate: '2026-12-01', dueDate: '2026-12-08',
                total: 738.38, registered: 718.38, awaitingReview: 20, manualExcluded: 64.28, projected: 0,
            })
        })

        it("ligado ao banco: parcela de compra antiga que o banco ainda não mandou entra no total (BB)", async () => {
            repository.sumRegisteredByInvoiceId.mockResolvedValue(981.26)
            repository.sumPendingForOpenCycle.mockResolvedValue(0)
            repository.findBankCardRows.mockResolvedValue([
                { id: "gol-1", description: "GOL LINHAS A* PARC 01/03 SAO PAULO   BR", originalDescription: "GOL LINHAS A* PARC 01/03 SAO PAULO   BR", amount: 160.97, invoiceYear: 2026, invoiceMonth: 11 },
                { id: "amz-6", description: "AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR", originalDescription: "AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR", amount: 64.29, invoiceYear: 2026, invoiceMonth: 11 },
            ])

            const result = await sut.getOpenInvoice("card-1", true, new Date(2026, 10, 18, 12))

            expect(result).toMatchObject({ projected: 225.26, total: 1206.52, registered: 981.26 })
        })

        it("previsão de parcelas na fatura do mês: só cartão ligado ao banco", async () => {
            repository.findBankCardRows.mockResolvedValue([
                { id: "gol-1", description: "GOL LINHAS A* PARC 01/03 SAO PAULO   BR", originalDescription: "GOL LINHAS A* PARC 01/03 SAO PAULO   BR", amount: 160.97, invoiceYear: 2026, invoiceMonth: 11 },
            ])
            const projected = await sut.getProjectedInstallments("card-1", 2027, 1, new Date(2026, 10, 18, 12))
            expect(projected).toEqual([expect.objectContaining({ description: "GOL LINHAS A* PARC 03/03 SAO PAULO   BR", currentInstallment: 3, year: 2027, month: 1 })])

            repository.cardHasBankCredit.mockResolvedValue(false)
            expect(await sut.getProjectedInstallments("card-1", 2027, 1, new Date(2026, 10, 18, 12))).toEqual([])
        })

        it('cartão manual: tudo que está na fatura conta', async () => {
            repository.sumRegisteredByInvoiceId.mockResolvedValue(0)
            repository.sumManualByInvoiceId.mockResolvedValue(300)

            const result = await sut.getOpenInvoice('card-1', false, new Date(2026, 10, 14, 12))

            expect(repository.sumPendingForOpenCycle).not.toHaveBeenCalled()
            expect(result).toMatchObject({ total: 300, registered: 300, awaitingReview: 0, manualExcluded: 0, projected: 0 })
            expect(repository.findBankCardRows).not.toHaveBeenCalled()
        })

        it('cartão sem crédito: nada', async () => {
            invoiceService.resolveInvoiceForDate = vi.fn(async () => undefined)
            expect(await sut.getOpenInvoice('card-1', true)).toBeNull()
        })
    })
})
