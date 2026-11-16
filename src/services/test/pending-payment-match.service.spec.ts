import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PendingPaymentMatchService } from '../pending-payment-match.service'
import { AppError } from '../../errors/AppError'

const NOW = new Date(2026, 10, 14, 12)
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day, 12)

describe('PendingPaymentMatchService', () => {
    let repo: any
    let sut: PendingPaymentMatchService

    beforeEach(() => {
        repo = {
            findPendingBillsForMatching: vi.fn().mockResolvedValue([]),
            findBankPaymentCandidates: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            settlePendingWithBankTransaction: vi.fn(),
            addDismissedPaymentMatch: vi.fn(),
        }
        sut = new PendingPaymentMatchService(repo)
    })

    describe('listMatches', () => {
        it('sugere o lançamento do banco que pagou a pendência e respeita o "Não é"', async () => {
            repo.findPendingBillsForMatching.mockResolvedValue([
                { id: 'itbi', description: 'Itbi', amount: 225.13, date: d(2026, 11, 7), type: 'EXPENSE', cardId: 'card-1', categoryId: null, dismissedPaymentMatchIds: [] },
                { id: 'caixa', description: 'Produto caixa', amount: 150, date: d(2026, 11, 9), type: 'EXPENSE', cardId: 'card-hab', categoryId: null, dismissedPaymentMatchIds: ['tx-prev'] },
            ])
            repo.findBankPaymentCandidates.mockResolvedValue([
                { id: 'tx-boleto', description: 'PAG BOLETO CONSTRUTORA MODELO', originalDescription: 'PAG BOLETO CONSTRUTORA MODELO', amount: 225.13, date: d(2026, 11, 5), type: 'EXPENSE', cardId: 'card-1', cardName: 'Inter', paymentMethod: 'DEBIT', externalId: 'e1', categoryId: null },
                { id: 'tx-prev', description: 'PREV CAIXA', originalDescription: 'PREV CAIXA', amount: 150, date: d(2026, 11, 9), type: 'EXPENSE', cardId: 'card-hab', cardName: 'Caixa', paymentMethod: 'DEBIT', externalId: 'e2', categoryId: null },
            ])

            const matches = await sut.listMatches('user-1', NOW)

            expect(matches).toEqual([
                { pendingId: 'itbi', transaction: expect.objectContaining({ id: 'tx-boleto', amount: 225.13, cardName: 'Inter' }) },
            ])
        })

        it('sem pendências não busca lançamentos', async () => {
            expect(await sut.listMatches('user-1', NOW)).toEqual([])
            expect(repo.findBankPaymentCandidates).not.toHaveBeenCalled()
        })
    })

    describe('settle', () => {
        const pending = { id: 'p', userId: 'user-1', status: 'PENDING', type: 'EXPENSE', categoryId: null }
        const tx = { id: 't', userId: 'user-1', status: 'PAID', type: 'EXPENSE', externalId: 'ext-1', amount: 151.2, date: d(2026, 11, 9), cardId: 'card-hab', paymentMethod: 'DEBIT', description: 'Seguro', originalDescription: 'PREV CAIXA', categoryId: 'cat-seguro' }

        it('dá baixa com os dados do banco e herda a categoria se a pendência não tinha', async () => {
            repo.findById.mockImplementation(async (id: string) => (id === 'p' ? pending : tx))
            await sut.settle('user-1', 'p', 't')
            expect(repo.settlePendingWithBankTransaction).toHaveBeenCalledWith('p', 't', {
                amount: 151.2, date: tx.date, cardId: 'card-hab', paymentMethod: 'DEBIT', externalId: 'ext-1', originalDescription: 'PREV CAIXA', categoryId: 'cat-seguro',
            })
        })

        it('não mexe em lançamento de outra pessoa', async () => {
            repo.findById.mockImplementation(async (id: string) => (id === 'p' ? pending : { ...tx, userId: 'outra' }))
            await expect(sut.settle('user-1', 'p', 't')).rejects.toBeInstanceOf(AppError)
            expect(repo.settlePendingWithBankTransaction).not.toHaveBeenCalled()
        })

        it('recusa lançamento que não veio do banco', async () => {
            repo.findById.mockImplementation(async (id: string) => (id === 'p' ? pending : { ...tx, externalId: null }))
            await expect(sut.settle('user-1', 'p', 't')).rejects.toThrow('não veio do banco')
        })

        it('recusa pendência que já foi paga', async () => {
            repo.findById.mockImplementation(async (id: string) => (id === 'p' ? { ...pending, status: 'PAID' } : tx))
            await expect(sut.settle('user-1', 'p', 't')).rejects.toThrow('não está em aberto')
        })
    })

    describe('dismiss', () => {
        it('guarda o "Não é" uma vez só', async () => {
            repo.findById.mockResolvedValue({ id: 'p', userId: 'user-1', dismissedPaymentMatchIds: ['t'] })
            await sut.dismiss('user-1', 'p', 't')
            expect(repo.addDismissedPaymentMatch).not.toHaveBeenCalled()

            repo.findById.mockResolvedValue({ id: 'p', userId: 'user-1', dismissedPaymentMatchIds: [] })
            await sut.dismiss('user-1', 'p', 't')
            expect(repo.addDismissedPaymentMatch).toHaveBeenCalledWith('p', 't')
        })
    })
})
