import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { WishService } from '../wish.service'
import { IWishRepository } from '../../types/protocols/wish-repository.protocol'
import { ISettingRepository } from '../../types/protocols/setting-repository.protocol'
import { ICategoryRepository } from '../../types/protocols/category-repository.protocol'
import { ICardRepository } from '../../types/protocols/card-repository.protocol'
import { IUserRepository } from '../../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../../types/protocols/family-repository.protocol'
import { ITransactionRepository } from '../../types/protocols/transaction-repository.protocol'
import { ITransactionUseCase } from '../../types/usecases/transaction.usecase'
import { Prisma } from '@prisma/client'

const NOW = new Date(2026, 10, 15, 12)

const wish = (overrides: any = {}) => ({
    id: 'w1',
    userId: 'user-id',
    year: 2026,
    month: 11,
    name: 'Fone',
    estimatedAmount: new Prisma.Decimal(500),
    actualAmount: null,
    categoryId: 'c-compras',
    priority: 0,
    status: 'OPEN',
    postponedCount: 0,
    link: null,
    notes: null,
    transactionId: null,
    goalId: null,
    createdByUserId: 'user-id',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
})

describe('WishService', () => {
    let wishRepo: Mocked<IWishRepository>
    let settingRepo: Mocked<ISettingRepository>
    let categoryRepo: Mocked<ICategoryRepository>
    let cardRepo: Mocked<ICardRepository>
    let userRepo: Mocked<IUserRepository>
    let familyRepo: Mocked<IFamilyRepository>
    let transactionRepo: Mocked<ITransactionRepository>
    let transactionService: Mocked<ITransactionUseCase>
    let goalRepo: any
    let sut: WishService

    beforeEach(() => {
        wishRepo = {
            findByPeriod: vi.fn().mockResolvedValue([]),
            findById: vi.fn(),
            create: vi.fn().mockImplementation(async (data: any) => wish({ ...data, id: 'new' })),
            update: vi.fn().mockImplementation(async (id: string, data: any) => wish({ id, ...data })),
            maxPriority: vi.fn().mockResolvedValue(-1),
            reorder: vi.fn(),
            findLinkedTransactionIds: vi.fn().mockResolvedValue([]),
        }
        settingRepo = { findByUserId: vi.fn().mockResolvedValue({ monthStartDay: 1 }), upsert: vi.fn() }
        categoryRepo = {
            create: vi.fn(),
            findAll: vi.fn(),
            findAllByUserIds: vi.fn(),
            findById: vi.fn().mockResolvedValue({ id: 'c-compras', userId: 'user-id', type: 'EXPENSE' }),
            update: vi.fn(),
            delete: vi.fn(),
            hasTransactions: vi.fn(),
        }
        cardRepo = { findById: vi.fn() } as any
        userRepo = {
            create: vi.fn(),
            findByEmail: vi.fn(),
            findById: vi.fn().mockResolvedValue({ id: 'user-id', accountType: 'PERSONAL', familyId: 'fam' }),
            update: vi.fn(),
            delete: vi.fn(),
        }
        familyRepo = { findCoupleAccount: vi.fn() } as any
        transactionRepo = { findAll: vi.fn().mockResolvedValue([]) } as any
        transactionService = { findById: vi.fn(), create: vi.fn() } as any
        goalRepo = { create: vi.fn().mockResolvedValue({ id: 'goal-1' }) } as any
        sut = new WishService(wishRepo, settingRepo, categoryRepo, cardRepo, userRepo, familyRepo, transactionRepo, transactionService, goalRepo)
    })

    describe('create', () => {
        it('sem período informado usa o período atual da conta (início no dia 5: 03/11 ainda é outubro)', async () => {
            settingRepo.findByUserId.mockResolvedValueOnce({ monthStartDay: 5 } as any)
            wishRepo.maxPriority.mockResolvedValueOnce(2)
            await sut.create('user-id', 'user-id', { name: 'Fone', estimatedAmount: 500 }, new Date(2026, 10, 3, 12))
            expect(wishRepo.create).toHaveBeenCalledWith(expect.objectContaining({ year: 2026, month: 10, priority: 3, status: 'OPEN', userId: 'user-id' }))
        })

        it('isCasal na conta pessoal grava na conta do casal da família', async () => {
            familyRepo.findCoupleAccount.mockResolvedValueOnce({ id: 'couple-id' } as any)
            categoryRepo.findById.mockResolvedValueOnce({ id: 'c-x', userId: 'couple-id', type: 'EXPENSE' } as any)
            await sut.create('user-id', 'user-id', { name: 'Sofá', estimatedAmount: 2000, isCasal: true, categoryId: 'c-x' }, NOW)
            expect(wishRepo.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'couple-id', createdByUserId: 'user-id' }))
        })

        it('isCasal sem conta do casal → 400', async () => {
            familyRepo.findCoupleAccount.mockResolvedValueOnce(null)
            await expect(sut.create('user-id', 'user-id', { name: 'Sofá', estimatedAmount: 2000, isCasal: true }, NOW)).rejects.toMatchObject({ statusCode: 400 })
        })

        it('categoria de receita → 400', async () => {
            categoryRepo.findById.mockResolvedValueOnce({ id: 'c', userId: 'user-id', type: 'INCOME' } as any)
            await expect(sut.create('user-id', 'user-id', { name: 'X', estimatedAmount: 1, categoryId: 'c' }, NOW)).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    it('delete é soft (status REMOVED)', async () => {
        wishRepo.findById.mockResolvedValueOnce(wish() as any)
        const result = await sut.remove('user-id', 'w1')
        expect(wishRepo.update).toHaveBeenCalledWith('w1', { status: 'REMOVED' })
        expect(result.status).toBe('REMOVED')
        expect(result.estimatedAmount).toBe(500)
    })

    it('não mexe em desejo de outra conta', async () => {
        wishRepo.findById.mockResolvedValueOnce(wish({ userId: 'outro' }) as any)
        await expect(sut.update('user-id', 'w1', { name: 'x' })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('reorder valida posse de todos e reatribui prioridade', async () => {
        wishRepo.findById.mockImplementation(async (id: string) => wish({ id }) as any)
        await sut.reorder('user-id', ['w2', 'w1'])
        expect(wishRepo.reorder).toHaveBeenCalledWith('user-id', ['w2', 'w1'])

        wishRepo.findById.mockImplementation(async (id: string) => wish({ id, userId: id === 'w9' ? 'outro' : 'user-id' }) as any)
        await expect(sut.reorder('user-id', ['w1', 'w9'])).rejects.toMatchObject({ statusCode: 404 })
    })

    it('candidatas: despesas dos últimos 14 dias entre 80% e 120% do estimado, ainda não ligadas', async () => {
        wishRepo.findById.mockResolvedValueOnce(wish() as any)
        transactionRepo.findAll.mockResolvedValueOnce([
            { id: 't1', description: 'Fone JBL', amount: new Prisma.Decimal(450), status: 'PAID', date: new Date(2026, 10, 10), categoryId: null, cardId: null },
            { id: 't2', description: 'Caro demais', amount: new Prisma.Decimal(700), status: 'PAID', date: new Date(2026, 10, 10), categoryId: null, cardId: null },
            { id: 't3', description: 'Já ligado', amount: new Prisma.Decimal(500), status: 'PAID', date: new Date(2026, 10, 10), categoryId: null, cardId: null },
            { id: 't4', description: 'Cancelado', amount: new Prisma.Decimal(500), status: 'CANCELLED', date: new Date(2026, 10, 10), categoryId: null, cardId: null },
        ] as any)
        wishRepo.findLinkedTransactionIds.mockResolvedValueOnce(['t3'])

        const result = await sut.candidates('user-id', 'w1', NOW)

        expect(transactionRepo.findAll).toHaveBeenCalledWith({
            userId: 'user-id',
            type: 'EXPENSE',
            dateFrom: new Date(2026, 10, 1),
            dateTo: new Date(2026, 10, 15, 23, 59, 59, 999),
        })
        expect(result.map((r) => r.id)).toEqual(['t1'])
        expect(result[0].amount).toBe(450)
    })

    describe('buy', () => {
        it('com transação existente: marca BOUGHT com o valor real', async () => {
            wishRepo.findById.mockResolvedValueOnce(wish() as any)
            transactionService.findById.mockResolvedValueOnce({ id: 't1', type: 'EXPENSE', amount: new Prisma.Decimal(480) } as any)
            const result = await sut.buy('user-id', 'w1', { transactionId: 't1' })
            expect(wishRepo.update).toHaveBeenCalledWith('w1', { status: 'BOUGHT', actualAmount: 480, transactionId: 't1' })
            expect(result.status).toBe('BOUGHT')
        })

        it('transação já ligada a outro desejo → 409', async () => {
            wishRepo.findById.mockResolvedValueOnce(wish() as any)
            transactionService.findById.mockResolvedValueOnce({ id: 't1', type: 'EXPENSE', amount: 480 } as any)
            wishRepo.findLinkedTransactionIds.mockResolvedValueOnce(['t1'])
            await expect(sut.buy('user-id', 'w1', { transactionId: 't1' })).rejects.toMatchObject({ statusCode: 409 })
        })

        it('criando a transação: na categoria do desejo, pendente no lado crédito', async () => {
            wishRepo.findById.mockResolvedValueOnce(wish() as any)
            cardRepo.findById.mockResolvedValueOnce({ id: 'card', userId: 'user-id', hasCredit: true, hasDebit: false } as any)
            transactionService.create.mockResolvedValueOnce({ id: 'novo' } as any)
            await sut.buy('user-id', 'w1', { transaction: { amount: 510, date: '2026-11-14', cardId: 'card' } })
            expect(transactionService.create).toHaveBeenCalledWith('user-id', expect.objectContaining({
                description: 'Fone',
                amount: 510,
                type: 'EXPENSE',
                status: 'PENDING',
                categoryId: 'c-compras',
                date: new Date(2026, 10, 14, 12),
            }))
            expect(wishRepo.update).toHaveBeenCalledWith('w1', { status: 'BOUGHT', actualAmount: 510, transactionId: 'novo' })
        })

        it('desejo já comprado não compra de novo', async () => {
            wishRepo.findById.mockResolvedValueOnce(wish({ status: 'BOUGHT' }) as any)
            await expect(sut.buy('user-id', 'w1', { transactionId: 't1' })).rejects.toMatchObject({ statusCode: 400 })
        })
    })

    describe('toGoal', () => {
        it('cria o objetivo com o valor estimado e tira o desejo da fila', async () => {
            wishRepo.findById.mockResolvedValueOnce(wish() as any)
            const result = await sut.toGoal('user-id', 'w1')
            expect(goalRepo.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-id', name: 'Fone', currentAmount: 0 }))
            expect(wishRepo.update).toHaveBeenCalledWith('w1', { status: 'GOAL', goalId: 'goal-1' })
            expect(result.status).toBe('GOAL')
        })

        it('desejo que não está em aberto não vira objetivo', async () => {
            wishRepo.findById.mockResolvedValueOnce(wish({ status: 'BOUGHT' }) as any)
            await expect(sut.toGoal('user-id', 'w1')).rejects.toMatchObject({ statusCode: 400 })
            expect(goalRepo.create).not.toHaveBeenCalled()
        })
    })
})
