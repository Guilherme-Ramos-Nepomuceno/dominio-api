import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
    CreateCategoryRuleController,
    UpdateCategoryRuleController,
    DeleteCategoryRuleController,
    ListCategoryRulesController,
    GetPluggyCategoryMapController,
    SetPluggyCategoryMapController,
} from '../category-rule.controller'
import { ValidationException } from '../../types/validation-exception'

describe('CategoryRule / Pluggy map controllers', () => {
    let ruleService: any
    let categorizationService: any
    let familyAccess: any

    beforeEach(() => {
        ruleService = {
            list: vi.fn().mockResolvedValue([]),
            create: vi.fn().mockResolvedValue({ id: 'r1' }),
            update: vi.fn().mockResolvedValue({ id: 'r1' }),
            delete: vi.fn(),
        }
        categorizationService = { listPluggyCategoryMap: vi.fn().mockResolvedValue([]), setPluggyCategoryMap: vi.fn().mockResolvedValue([]) }
        familyAccess = { assertCanWrite: vi.fn() }
    })

    it('GET /category-rules', async () => {
        expect((await new ListCategoryRulesController(ruleService).handle({ userId: 'u' })).statusCode).toBe(200)
    })

    it('POST exige merchantKey ou description', async () => {
        const sut = new CreateCategoryRuleController(ruleService, familyAccess)
        await expect(sut.handle({ userId: 'u', body: { categoryId: 'c1' } })).rejects.toThrow(ValidationException)
        const response = await sut.handle({ userId: 'u', baseUserId: 'u', body: { merchantKey: 'ifood', categoryId: 'c1', source: 'LEARNED' } })
        expect(response.statusCode).toBe(201)
        expect(ruleService.create).toHaveBeenCalledWith('u', { merchantKey: 'ifood', categoryId: 'c1', source: 'LEARNED' })
        expect(familyAccess.assertCanWrite).toHaveBeenCalledWith('u', 'u')
    })

    it('PUT/DELETE', async () => {
        await new UpdateCategoryRuleController(ruleService, familyAccess).handle({ userId: 'u', id: 'r1', body: { maxAmount: 60 } })
        expect(ruleService.update).toHaveBeenCalledWith('u', 'r1', { maxAmount: 60 })
        const response = await new DeleteCategoryRuleController(ruleService, familyAccess).handle({ userId: 'u', id: 'r1' })
        expect(response.statusCode).toBe(204)
    })

    it('GET/PUT /pluggy/category-map (nome com espaço vem codificado na URL)', async () => {
        await new GetPluggyCategoryMapController(categorizationService).handle({ userId: 'u' })
        expect(categorizationService.listPluggyCategoryMap).toHaveBeenCalledWith('u')

        const sut = new SetPluggyCategoryMapController(categorizationService, familyAccess)
        await expect(sut.handle({ userId: 'u', params: { pluggyCategory: 'Groceries' }, body: {} })).rejects.toThrow(ValidationException)
        await sut.handle({ userId: 'u', params: { pluggyCategory: 'Food%20and%20drinks' }, body: { categoryId: null } })
        expect(categorizationService.setPluggyCategoryMap).toHaveBeenCalledWith('u', 'Food and drinks', null)
    })
})
