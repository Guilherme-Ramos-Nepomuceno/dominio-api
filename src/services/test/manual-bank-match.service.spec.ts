import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ManualBankMatchService } from '../manual-bank-match.service'
import { bankSeriesDismissKey } from '../../utils/card-installments'

const d = (iso: string) => new Date(`${iso}T12:00:00`)
const USER = 'u1'
const CARD = 'bb'

// Cartão do BB em produção: "kitshampoo" lançado à mão em 5x e a compra da
// Amazon parcelada que veio do banco, mesma fatura e valor a centavos.
const kit1 = { id: 'kit-1', userId: USER, cardId: CARD, externalId: null, type: 'EXPENSE', status: 'PAID', description: 'kitshampoo', originalDescription: null, amount: 64.33, categoryId: 'saude', installments: 5, parentId: null }
const kit2 = { ...kit1, id: 'kit-2', amount: 64.28, parentId: 'kit-1' }
const amazon5 = { id: 'amz-5', userId: USER, cardId: CARD, externalId: 'p-5', type: 'EXPENSE', status: 'PAID', description: 'AMAZONMKTPLC* PARC 05/09 SANTO ANDRE BR', originalDescription: 'AMAZONMKTPLC* PARC 05/09 SANTO ANDRE BR', amount: 64.29, categoryId: 'lazer', installments: null, parentId: null }
const oleo = { ...kit1, id: 'oleo', description: 'troca de óleo', amount: 210, installments: null, categoryId: 'transporte' }
const renato = { ...amazon5, id: 'renato-2', description: 'RenatoApareci PARC 02/02 VARZEA GRANDBR', originalDescription: 'RenatoApareci PARC 02/02 VARZEA GRANDBR', amount: 210 }

function makeRepository() {
    const byId: Record<string, any> = { [kit1.id]: kit1, [kit2.id]: kit2, [amazon5.id]: amazon5, [oleo.id]: oleo, [renato.id]: renato }
    return {
        cardHasBankCredit: vi.fn(async () => true),
        findManualCardRows: vi.fn(async () => [] as any[]),
        findBankRowsByInvoiceIds: vi.fn(async () => [] as any[]),
        findMergeCandidate: vi.fn(async (id: string) => byId[id] ?? null),
        findManualSeriesIds: vi.fn(async () => ['kit-1', 'kit-2', 'kit-3', 'kit-4', 'kit-5']),
        findBankRowsByAmount: vi.fn(async () => [] as any[]),
        mergeManualIntoBank: vi.fn(async () => undefined),
        addDismissedMatch: vi.fn(async () => undefined),
    }
}

describe('ManualBankMatchService', () => {
    let repository: ReturnType<typeof makeRepository>
    let cards: { findById: ReturnType<typeof vi.fn> }
    let sut: ManualBankMatchService

    beforeEach(() => {
        repository = makeRepository()
        cards = { findById: vi.fn(async () => ({ id: CARD, userId: USER })) }
        sut = new ManualBankMatchService(repository as any, cards as any)
    })

    it('lista o par kitshampoo × Amazon da fatura de outubro', async () => {
        repository.findManualCardRows.mockResolvedValue([
            { id: 'kit-1', description: 'kitshampoo', amount: 64.33, date: d('2026-09-24'), invoiceId: 'out', seriesRootId: 'kit-1', dismissed: [], currentInstallment: 1, installments: 5 },
        ])
        repository.findBankRowsByInvoiceIds.mockResolvedValue([
            { id: 'amz-5', description: amazon5.description, originalDescription: amazon5.description, amount: 64.29, date: d('2026-09-18'), invoiceId: 'out' },
        ])

        const result = await sut.listMatches(USER, CARD, d('2026-11-18'))

        expect(repository.findBankRowsByInvoiceIds).toHaveBeenCalledWith(CARD, ['out'])
        expect(result).toEqual([
            {
                manual: { id: 'kit-1', description: 'kitshampoo', amount: 64.33, date: d('2026-09-24').toISOString(), currentInstallment: 1, installments: 5 },
                bank: { id: 'amz-5', description: amazon5.description, originalDescription: amazon5.description, amount: 64.29, date: d('2026-09-18').toISOString() },
            },
        ])
    })

    it('cartão de outra pessoa: 404; cartão sem banco: nada', async () => {
        cards.findById.mockResolvedValue({ id: CARD, userId: 'outra' })
        await expect(sut.listMatches(USER, CARD)).rejects.toMatchObject({ statusCode: 404 })

        cards.findById.mockResolvedValue({ id: CARD, userId: USER })
        repository.cardHasBankCredit.mockResolvedValue(false)
        expect(await sut.listMatches(USER, CARD)).toEqual([])
        expect(repository.findManualCardRows).not.toHaveBeenCalled()
    })

    it('juntar a série: as parcelas da Amazon ficam com nome e categoria da pessoa; as 5 à mão somem', async () => {
        repository.findBankRowsByAmount.mockResolvedValue([
            { id: 'amz-4', description: 'AMAZONMKTPLC* PARC 04/09 SANTO ANDRE BR', originalDescription: 'AMAZONMKTPLC* PARC 04/09 SANTO ANDRE BR', amount: 64.29 },
            { id: 'amz-5', description: amazon5.description, originalDescription: amazon5.description, amount: 64.29 },
            { id: 'amz-6', description: 'AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR', originalDescription: 'AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR', amount: 64.29 },
            // Mesmo valor, outra compra: não entra.
            { id: 'outra', description: 'TIKTOK PARC 01/02', originalDescription: 'TIKTOK PARC 01/02', amount: 64.29 },
        ])

        const result = await sut.merge(USER, 'kit-1', 'amz-5')

        expect(repository.findManualSeriesIds).toHaveBeenCalledWith(USER, 'kit-1')
        expect(repository.findBankRowsByAmount).toHaveBeenCalledWith(CARD, expect.closeTo(64.19, 5), expect.closeTo(64.39, 5))
        expect(repository.mergeManualIntoBank).toHaveBeenCalledWith(
            ['kit-1', 'kit-2', 'kit-3', 'kit-4', 'kit-5'],
            ['amz-4', 'amz-5', 'amz-6'],
            { description: 'kitshampoo', categoryId: 'saude' },
        )
        expect(result).toEqual({ merged: 3, removed: 5 })
    })

    it('a partir de uma parcela do meio, acha a série pela raiz', async () => {
        repository.findBankRowsByAmount.mockResolvedValue([{ id: 'amz-5', description: amazon5.description, originalDescription: amazon5.description, amount: 64.29 }])
        await sut.merge(USER, 'kit-2', 'amz-5')
        expect(repository.findManualSeriesIds).toHaveBeenCalledWith(USER, 'kit-1')
    })

    it('lançamento à vista × parcela única do banco: junta só os dois', async () => {
        repository.findBankRowsByAmount.mockResolvedValue([{ id: 'renato-2', description: renato.description, originalDescription: renato.description, amount: 210 }])
        const result = await sut.merge(USER, 'oleo', 'renato-2')
        expect(repository.findManualSeriesIds).not.toHaveBeenCalled()
        expect(repository.mergeManualIntoBank).toHaveBeenCalledWith(['oleo'], ['renato-2'], { description: 'troca de óleo', categoryId: 'transporte' })
        expect(result).toEqual({ merged: 1, removed: 1 })
    })

    it('recusa: lado errado, cartão diferente, de outra pessoa', async () => {
        await expect(sut.merge(USER, 'amz-5', 'kit-1')).rejects.toMatchObject({ statusCode: 400 })
        repository.findMergeCandidate.mockImplementation(async (id: string) => (id === 'amz-5' ? { ...amazon5, cardId: 'outro' } : kit1))
        await expect(sut.merge(USER, 'kit-1', 'amz-5')).rejects.toMatchObject({ statusCode: 400 })
        await expect(sut.merge('intruso', 'kit-1', 'amz-5')).rejects.toMatchObject({ statusCode: 404 })
        expect(repository.mergeManualIntoBank).not.toHaveBeenCalled()
    })

    it('"Não é": marca a série do banco em todas as parcelas à mão', async () => {
        await sut.dismiss(USER, 'kit-2', 'amz-5')
        expect(repository.addDismissedMatch).toHaveBeenCalledWith(['kit-1', 'kit-2', 'kit-3', 'kit-4', 'kit-5'], bankSeriesDismissKey(amazon5))
    })
})
