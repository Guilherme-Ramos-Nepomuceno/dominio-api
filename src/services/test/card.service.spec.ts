import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { CardService } from '../card.service'
import { ICardRepository, CardWithSavings } from '../../types/protocols/card-repository.protocol'
import { IStatsRepository } from '../../types/protocols/stats-repository.protocol'
import { ITransactionRepository } from '../../types/protocols/transaction-repository.protocol'
import { ISavingsRepository } from '../../types/protocols/savings-repository.protocol'
import { AppError } from '../../errors/AppError'
import { Card } from '@prisma/client'

const mockDate = new Date()

const mockCard: Card = {
    id: 'card-1',
    name: 'My Custom Card',
    userId: 'user-id',
    bankName: 'Nubank',
    lastDigits: '1234',
    hasCredit: true,
    hasDebit: false,
    kind: 'CARD',
    color: '#000000',
    limit: null,
    dueDate: 10,
    createdAt: mockDate,
    updatedAt: mockDate
}

const mockCardWithSavings: CardWithSavings = {
    ...mockCard,
    savings: []
}

describe('CardService', () => {
    let mockCardRepository: Mocked<ICardRepository>
    let mockStatsRepository: Mocked<IStatsRepository>
    let mockTransactionRepository: Mocked<ITransactionRepository>
    let mockSavingsRepository: Mocked<ISavingsRepository>
    let sut: CardService

    beforeEach(() => {
        mockCardRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        }

        mockStatsRepository = {
            getTransactionsInPeriod: vi.fn(),
            getTransactionsInPeriodForCouple: vi.fn(),
            getCardTransactionsForInvoices: vi.fn(),
            sumPendingExpenseByCards: vi.fn().mockResolvedValue(new Map()),
            getAccountBalances: vi.fn().mockResolvedValue(new Map()),
            getCardsByUserId: vi.fn(),
            getSavingsTotals: vi.fn(),
        } as any

        mockTransactionRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllForCouple: vi.fn(),
            findById: vi.fn(),
            findByParentId: vi.fn(),
            findPendingByUserId: vi.fn(),
            findByCardAndMonth: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
            cancelSeriesFrom: vi.fn(),
            reassignCard: vi.fn(),
            delete: vi.fn(),
            deleteAllByUserId: vi.fn(),
            countByCategory: vi.fn(),
        } as any

        mockSavingsRepository = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllForCouple: vi.fn(),
            findById: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
            getTotalByUserId: vi.fn(),
            reassignCard: vi.fn(),
        } as any

        sut = new CardService(mockCardRepository, mockStatsRepository, mockTransactionRepository, mockSavingsRepository)
    })

    describe('create', () => {
        it('should create a card successfully, backfilling closingDate from bank defaults when missing', async () => {
            mockCardRepository.create.mockResolvedValueOnce(mockCard)
            const input = {
                name: 'My Custom Card',
                bankName: 'Nubank',
                lastDigits: '1234',
                hasCredit: true,
                hasDebit: false,
                color: '#000000',
                dueDate: 10
            }

            const result = await sut.create('user-id', input)

            // 'Nubank' (maiúsculo) não bate com nenhuma chave do mapa de bancos
            // (que usa nomes em minúsculo, como o resto do app) — cai no fallback
            // "other". dueDate já veio preenchido, então não é sobrescrito.
            expect(mockCardRepository.create).toHaveBeenCalledWith({ ...input, closingDate: 5, userId: 'user-id' })
            expect(result).toEqual(mockCard)
        })

        it('should not backfill closingDate/dueDate for a debit-only account', async () => {
            mockCardRepository.create.mockResolvedValueOnce(mockCard)
            const input = {
                name: 'Conta Corrente',
                bankName: 'nubank',
                lastDigits: '1234',
                hasCredit: false,
                hasDebit: true,
                color: '#000000',
            }

            await sut.create('user-id', input)

            expect(mockCardRepository.create).toHaveBeenCalledWith({ ...input, userId: 'user-id' })
        })

        it('should not override an explicitly provided closingDate/dueDate', async () => {
            mockCardRepository.create.mockResolvedValueOnce(mockCard)
            const input = {
                name: 'My Custom Card',
                bankName: 'nubank',
                lastDigits: '1234',
                hasCredit: true,
                hasDebit: false,
                color: '#000000',
                dueDate: 20,
                closingDate: 13,
            }

            await sut.create('user-id', input)

            expect(mockCardRepository.create).toHaveBeenCalledWith({ ...input, userId: 'user-id' })
        })
    })

    describe('findAll', () => {
        it('should return processed cards with expenses for CREDIT cards', async () => {
            mockCardRepository.findAll.mockResolvedValueOnce([
                { ...mockCard, hasCredit: true, hasDebit: false, savings: [] },
                { ...mockCard, id: 'card-2', hasCredit: false, hasDebit: true, savings: [] }
            ])
            mockStatsRepository.sumPendingExpenseByCards.mockResolvedValueOnce(new Map([['card-1', 100]]))
            mockStatsRepository.getAccountBalances.mockResolvedValueOnce(new Map([['card-2', 500]]))

            const result = await sut.findAll('user-id')

            expect(result).toHaveLength(2)

            // Somas de todos os cartões numa consulta só, cada uma com os cartões certos.
            expect(mockStatsRepository.sumPendingExpenseByCards).toHaveBeenCalledTimes(1)
            expect(mockStatsRepository.sumPendingExpenseByCards).toHaveBeenCalledWith('user-id', ['card-1'])
            expect(mockStatsRepository.getAccountBalances).toHaveBeenCalledTimes(1)
            expect(mockStatsRepository.getAccountBalances).toHaveBeenCalledWith('user-id', ['card-2'])

            // assertions on CREDIT card logic
            expect(result[0].id).toBe('card-1')
            expect(result[0].spentAmount).toBe(100)
            expect(result[0].calculatedBalance).toBe(0)

            // assertions on DEBIT card logic
            expect(result[1].id).toBe('card-2')
            expect(result[1].spentAmount).toBe(0)
            expect(result[1].calculatedBalance).toBe(500)
        })

        it('cartão combinado recebe as duas somas; cartão sem lançamento fica zerado', async () => {
            mockCardRepository.findAll.mockResolvedValueOnce([
                { ...mockCard, hasCredit: true, hasDebit: true, savings: [] },
                { ...mockCard, id: 'card-2', hasCredit: true, hasDebit: false, savings: [] },
            ])
            mockStatsRepository.sumPendingExpenseByCards.mockResolvedValueOnce(new Map([['card-1', 70]]))
            mockStatsRepository.getAccountBalances.mockResolvedValueOnce(new Map([['card-1', 30]]))

            const result = await sut.findAll('user-id')

            expect(mockStatsRepository.sumPendingExpenseByCards).toHaveBeenCalledWith('user-id', ['card-1', 'card-2'])
            expect(mockStatsRepository.getAccountBalances).toHaveBeenCalledWith('user-id', ['card-1'])
            expect(result.map((c) => [c.id, c.spentAmount, c.calculatedBalance])).toEqual([['card-1', 70, 30], ['card-2', 0, 0]])
        })

        it('sem cartão não faz mais nenhuma consulta', async () => {
            mockCardRepository.findAll.mockResolvedValueOnce([])

            expect(await sut.findAll('user-id')).toEqual([])
            expect(mockStatsRepository.sumPendingExpenseByCards).not.toHaveBeenCalled()
            expect(mockStatsRepository.getAccountBalances).not.toHaveBeenCalled()
        })
    })

    describe('findById', () => {
        it('should throw AppError if card is not found', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should throw AppError if card does not belong to user', async () => {
            mockCardRepository.findById.mockResolvedValueOnce({ ...mockCardWithSavings, userId: 'other-user' })

            await expect(sut.findById('user-id', 'invalid-id')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should return card on success', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCardWithSavings)

            const result = await sut.findById('user-id', 'card-1')

            expect(result).toEqual(mockCardWithSavings)
        })
    })

    describe('update', () => {
        it('should throw AppError if card is not found or unauthorized', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.update('user-id', 'invalid-id', { name: 'New Name' })).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should update card on success', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCardWithSavings)
            mockCardRepository.update.mockResolvedValueOnce({ ...mockCard, name: 'New Name' })

            const result = await sut.update('user-id', 'card-1', { name: 'New Name' })

            expect(mockCardRepository.update).toHaveBeenCalledWith('card-1', { name: 'New Name' })
            expect(result.name).toBe('New Name')
        })
    })

    describe('delete', () => {
        it('should throw AppError if card is not found or unauthorized', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(null)

            await expect(sut.delete('user-id', 'invalid-id')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
        })

        it('should delete card on success', async () => {
            mockCardRepository.findById.mockResolvedValueOnce(mockCardWithSavings)
            mockCardRepository.delete.mockResolvedValueOnce(mockCard)

            await sut.delete('user-id', 'card-1')

            expect(mockCardRepository.delete).toHaveBeenCalledWith('card-1')
        })
    })

    describe('merge', () => {
        it('should throw AppError when merging a card with itself', async () => {
            await expect(sut.merge('user-id', 'card-1', 'card-1')).rejects.toThrow(AppError)
            expect(mockCardRepository.findById).not.toHaveBeenCalled()
        })

        it('should reassign transactions and savings, union capabilities, and delete the secondary card', async () => {
            const primary = { ...mockCardWithSavings, id: 'card-1', hasCredit: false, hasDebit: true }
            const secondary = { ...mockCardWithSavings, id: 'card-2', hasCredit: true, hasDebit: false }

            mockCardRepository.findById
                .mockResolvedValueOnce(primary) // findById(primaryId)
                .mockResolvedValueOnce(secondary) // findById(secondaryId)

            mockCardRepository.update.mockResolvedValueOnce({ ...primary, hasCredit: true, hasDebit: true })

            const result = await sut.merge('user-id', 'card-1', 'card-2')

            expect(mockTransactionRepository.reassignCard).toHaveBeenCalledWith('user-id', 'card-2', 'card-1')
            expect(mockSavingsRepository.reassignCard).toHaveBeenCalledWith('user-id', 'card-2', 'card-1')
            expect(mockCardRepository.update).toHaveBeenCalledWith('card-1', { hasCredit: true, hasDebit: true })
            expect(mockCardRepository.delete).toHaveBeenCalledWith('card-2')
            expect(result.hasCredit).toBe(true)
            expect(result.hasDebit).toBe(true)
        })

        it('should throw AppError if either card is not found or unauthorized', async () => {
            mockCardRepository.findById
                .mockResolvedValueOnce(mockCardWithSavings)
                .mockResolvedValueOnce(null)

            await expect(sut.merge('user-id', 'card-1', 'card-2')).rejects.toThrow(new AppError('Cartão não encontrado', 404))
            expect(mockCardRepository.delete).not.toHaveBeenCalled()
        })
    })

    describe('vínculo com o banco', () => {
        it('cartão de crédito vinculado: limite, fechamento e vencimento não são editáveis (vêm do banco)', async () => {
            const bankSync = { cardHasBankCredit: vi.fn().mockResolvedValue(true) } as any
            sut = new CardService(mockCardRepository, mockStatsRepository, mockTransactionRepository, mockSavingsRepository, bankSync)
            mockCardRepository.findById.mockResolvedValue(mockCardWithSavings)
            mockCardRepository.update.mockResolvedValue(mockCard)

            await sut.update('user-id', 'card-1', { name: 'Novo nome', limit: 9999, closingDate: 1, dueDate: 2 })

            expect(mockCardRepository.update).toHaveBeenCalledWith('card-1', { name: 'Novo nome' })
        })

        it('saldo da conta vinculada é o do banco, não a soma dos registros', async () => {
            const bankSync = {
                getCardsBankInfo: vi.fn().mockResolvedValue({
                    byCard: new Map([['card-1', { account: { balance: 15, syncedAt: null }, credit: null }]]),
                    bankCreditCardIds: new Set(),
                }),
            } as any
            sut = new CardService(mockCardRepository, mockStatsRepository, mockTransactionRepository, mockSavingsRepository, bankSync)
            mockCardRepository.findAll.mockResolvedValue([{ ...mockCardWithSavings, hasCredit: false, hasDebit: true }])
            mockStatsRepository.getAccountBalances.mockResolvedValue(new Map([['card-1', -38891.03]]))

            const [card] = await sut.findAll('user-id')

            expect(card.calculatedBalance).toBe(15)
            expect(card.bank).toEqual({ account: { balance: 15, syncedAt: null }, credit: null })
        })

        it('fatura aberta: vínculo com o banco sai da mesma consulta dos dados do banco, sem consulta por cartão', async () => {
            const bankSync = {
                getCardsBankInfo: vi.fn().mockResolvedValue({ byCard: new Map(), bankCreditCardIds: new Set(['card-1']) }),
                getOpenInvoice: vi.fn().mockImplementation(async (cardId: string) => ({ cardId })),
                cardHasBankCredit: vi.fn(),
            } as any
            sut = new CardService(mockCardRepository, mockStatsRepository, mockTransactionRepository, mockSavingsRepository, bankSync)
            mockCardRepository.findAll.mockResolvedValue([
                { ...mockCardWithSavings, hasCredit: true, hasDebit: false },
                { ...mockCardWithSavings, id: 'card-2', hasCredit: true, hasDebit: false },
                { ...mockCardWithSavings, id: 'card-3', hasCredit: false, hasDebit: true },
            ])

            const cards = await sut.findAll('user-id')

            expect(bankSync.cardHasBankCredit).not.toHaveBeenCalled()
            expect(bankSync.getOpenInvoice).toHaveBeenCalledTimes(2)
            expect(bankSync.getOpenInvoice).toHaveBeenCalledWith('card-1', true)
            expect(bankSync.getOpenInvoice).toHaveBeenCalledWith('card-2', false)
            // Ordem dos cartões preservada, e só crédito tem fatura aberta.
            expect(cards.map((c) => c.openInvoice)).toEqual([{ cardId: 'card-1' }, { cardId: 'card-2' }, null])
        })

        it('falha ao montar a fatura aberta de um cartão não derruba a tela', async () => {
            const bankSync = {
                getCardsBankInfo: vi.fn().mockResolvedValue({ byCard: new Map(), bankCreditCardIds: new Set() }),
                getOpenInvoice: vi.fn().mockRejectedValue(new Error('boom')),
            } as any
            sut = new CardService(mockCardRepository, mockStatsRepository, mockTransactionRepository, mockSavingsRepository, bankSync)
            mockCardRepository.findAll.mockResolvedValue([{ ...mockCardWithSavings, hasCredit: true, hasDebit: false }])

            const [card] = await sut.findAll('user-id')

            expect(card.openInvoice).toBeNull()
        })
    })
})
