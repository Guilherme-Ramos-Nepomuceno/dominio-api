import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GetPlanController, UpdatePlanController, ConfirmPlanController } from '../plan.controller'
import { CreateWishController, BuyWishController, ReorderWishesController, ListWishesController } from '../wish.controller'
import { UpdateCategoryGroupController } from '../category-group.controller'
import { ValidationException } from '../../types/validation-exception'
import { AppError } from '../../errors/AppError'

describe('Plan / Wish / CategoryGroup controllers', () => {
    let planService: any
    let wishService: any
    let groupService: any
    let familyAccess: any

    beforeEach(() => {
        planService = {
            getPlan: vi.fn().mockResolvedValue({ status: 'NONE' }),
            updatePlan: vi.fn().mockResolvedValue({ status: 'DRAFT' }),
            confirmPlan: vi.fn().mockResolvedValue({ status: 'CONFIRMED' }),
        }
        wishService = {
            list: vi.fn().mockResolvedValue([]),
            create: vi.fn().mockResolvedValue({ id: 'w' }),
            buy: vi.fn().mockResolvedValue({ id: 'w', status: 'BOUGHT' }),
            reorder: vi.fn().mockResolvedValue([]),
        }
        groupService = { update: vi.fn().mockResolvedValue({ id: 'g' }) }
        familyAccess = { assertCanWrite: vi.fn().mockResolvedValue(undefined) }
    })

    it('GET /plans/:year/:month converte os params', async () => {
        const response = await new GetPlanController(planService).handle({ userId: 'u', params: { year: '2026', month: '11' } })
        expect(planService.getPlan).toHaveBeenCalledWith('u', 2026, 11)
        expect(response.statusCode).toBe(200)
    })

    it('PUT /plans valida o body e exige escrita', async () => {
        const sut = new UpdatePlanController(planService, familyAccess)
        await expect(sut.handle({ userId: 'u', params: { year: '2026', month: '11' }, body: { budgetAmount: -1 } })).rejects.toThrow(ValidationException)

        await sut.handle({ userId: 'couple', baseUserId: 'u', params: { year: '2026', month: '11' }, body: { budgetAmount: null, categories: [{ categoryId: 'c', plannedVariable: 10 }] } })
        expect(familyAccess.assertCanWrite).toHaveBeenCalledWith('u', 'couple')
        expect(planService.updatePlan).toHaveBeenCalledWith('couple', 2026, 11, { budgetAmount: null, categories: [{ categoryId: 'c', plannedVariable: 10 }] })
    })

    it('confirmar plano fechado devolve 409', async () => {
        planService.confirmPlan.mockRejectedValueOnce(new AppError('fechado', 409))
        const response = await new ConfirmPlanController(planService, familyAccess).handle({ userId: 'u', params: { year: '2026', month: '11' } })
        expect(response.statusCode).toBe(409)
    })

    it('POST /wishes passa o baseUserId como autor', async () => {
        const response = await new CreateWishController(wishService, familyAccess).handle({ userId: 'u', baseUserId: 'u', body: { name: 'Fone', estimatedAmount: 300, isCasal: true } })
        expect(response.statusCode).toBe(201)
        expect(wishService.create).toHaveBeenCalledWith('u', 'u', { name: 'Fone', estimatedAmount: 300, isCasal: true })
    })

    it('GET /wishes aceita year/month na query', async () => {
        await new ListWishesController(wishService).handle({ userId: 'u', query: { year: '2026', month: '12' } })
        expect(wishService.list).toHaveBeenCalledWith('u', 2026, 12)
    })

    it('POST /wishes/:id/buy exige transactionId OU transaction', async () => {
        const sut = new BuyWishController(wishService, familyAccess)
        await expect(sut.handle({ userId: 'u', id: 'w', body: {} })).rejects.toThrow(ValidationException)
        await expect(sut.handle({ userId: 'u', id: 'w', body: { transactionId: 't', transaction: { amount: 1, date: '2026-11-01' } } })).rejects.toThrow(ValidationException)
        await sut.handle({ userId: 'u', id: 'w', body: { transactionId: 't' } })
        expect(wishService.buy).toHaveBeenCalledWith('u', 'w', { transactionId: 't' })
    })

    it('PATCH /wishes/reorder valida ids', async () => {
        const sut = new ReorderWishesController(wishService, familyAccess)
        await expect(sut.handle({ userId: 'u', body: { ids: [] } })).rejects.toThrow(ValidationException)
        await sut.handle({ userId: 'u', body: { ids: ['a', 'b'] } })
        expect(wishService.reorder).toHaveBeenCalledWith('u', ['a', 'b'])
    })

    it('PUT /category-groups/:id valida e atualiza', async () => {
        const sut = new UpdateCategoryGroupController(groupService, familyAccess)
        await expect(sut.handle({ userId: 'u', id: 'g', body: { name: '' } })).rejects.toThrow(ValidationException)
        await sut.handle({ userId: 'u', id: 'g', body: { countsInWeeklyLimit: false } })
        expect(groupService.update).toHaveBeenCalledWith('u', 'g', { countsInWeeklyLimit: false })
    })
})
