import { injectable, inject } from 'tsyringe'
import { CategoryRule } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { ICategoryRuleRepository } from '../types/protocols/category-rule-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryRuleUseCase, CategoryRuleDTO, CreateCategoryRuleDTO, UpdateCategoryRuleDTO } from '../types/usecases/category-rule.usecase'
import { normalizeMerchantKey } from '../utils/merchant-key'
import { round2 } from '../utils/plan-period'

function toDTO(rule: CategoryRule): CategoryRuleDTO {
    return {
        id: rule.id,
        merchantKey: rule.merchantKey,
        categoryId: rule.categoryId,
        minAmount: rule.minAmount === null ? null : round2(Number(rule.minAmount)),
        maxAmount: rule.maxAmount === null ? null : round2(Number(rule.maxAmount)),
        source: rule.source,
        hits: rule.hits,
        createdAt: rule.createdAt.toISOString(),
        updatedAt: rule.updatedAt.toISOString(),
    }
}

const sameBound = (a: unknown, b: number | null) => (a === null || a === undefined ? b === null : b !== null && round2(Number(a)) === round2(b))

// Regras "sempre colocar <comerciante> em <categoria>" (fonte RULE). Valem
// só pra lançamento do mesmo tipo (receita/despesa) da categoria — checado na
// hora de aplicar (CategorizationService).
@injectable()
export class CategoryRuleService implements ICategoryRuleUseCase {
    constructor(
        @inject(TOKENS.CategoryRuleRepository) private categoryRuleRepository: ICategoryRuleRepository,
        @inject(TOKENS.CategoryRepository) private categoryRepository: ICategoryRepository,
    ) { }

    private resolveMerchantKey(data: { merchantKey?: string; description?: string }): string {
        const key = normalizeMerchantKey(data.merchantKey ?? data.description)
        if (!key) throw new AppError('Não foi possível identificar o comerciante (informe merchantKey ou description)', 400)
        return key
    }

    private async assertOwnCategory(userId: string, categoryId: string): Promise<void> {
        const category = await this.categoryRepository.findById(categoryId)
        if (!category || category.userId !== userId) throw new AppError('Categoria não encontrada', 404)
    }

    private assertRange(min: number | null | undefined, max: number | null | undefined): void {
        if (min !== null && min !== undefined && max !== null && max !== undefined && min > max) {
            throw new AppError('O valor mínimo da regra não pode ser maior que o máximo', 400)
        }
    }

    private async findOwn(userId: string, id: string): Promise<CategoryRule> {
        const rule = await this.categoryRuleRepository.findById(id)
        if (!rule || rule.userId !== userId) throw new AppError('Regra não encontrada', 404)
        return rule
    }

    // Mesma chave + mesma faixa = a mesma regra (a outra seria inalcançável).
    private async assertNoDuplicate(userId: string, merchantKey: string, min: number | null, max: number | null, ignoreId?: string): Promise<void> {
        const existing = await this.categoryRuleRepository.findByMerchantKeys(userId, [merchantKey])
        const duplicate = existing.find((r) => r.id !== ignoreId && sameBound(r.minAmount, min) && sameBound(r.maxAmount, max))
        if (duplicate) throw new AppError('Já existe uma regra para esse comerciante nessa faixa de valor', 409)
    }

    async list(userId: string): Promise<CategoryRuleDTO[]> {
        return (await this.categoryRuleRepository.findByUserId(userId)).map(toDTO)
    }

    async create(userId: string, data: CreateCategoryRuleDTO): Promise<CategoryRuleDTO> {
        const merchantKey = this.resolveMerchantKey(data)
        await this.assertOwnCategory(userId, data.categoryId)
        const min = data.minAmount ?? null
        const max = data.maxAmount ?? null
        this.assertRange(min, max)
        await this.assertNoDuplicate(userId, merchantKey, min, max)

        const rule = await this.categoryRuleRepository.create({
            userId,
            merchantKey,
            categoryId: data.categoryId,
            minAmount: min === null ? null : round2(min),
            maxAmount: max === null ? null : round2(max),
            source: data.source ?? 'MANUAL',
        })
        return toDTO(rule)
    }

    async update(userId: string, id: string, data: UpdateCategoryRuleDTO): Promise<CategoryRuleDTO> {
        const current = await this.findOwn(userId, id)
        const merchantKey = data.merchantKey !== undefined || data.description !== undefined ? this.resolveMerchantKey(data) : current.merchantKey
        if (data.categoryId) await this.assertOwnCategory(userId, data.categoryId)
        const min = data.minAmount !== undefined ? data.minAmount : current.minAmount === null ? null : Number(current.minAmount)
        const max = data.maxAmount !== undefined ? data.maxAmount : current.maxAmount === null ? null : Number(current.maxAmount)
        this.assertRange(min, max)
        await this.assertNoDuplicate(userId, merchantKey, min ?? null, max ?? null, id)

        const rule = await this.categoryRuleRepository.update(id, {
            merchantKey,
            ...(data.categoryId && { categoryId: data.categoryId }),
            minAmount: min === null || min === undefined ? null : round2(min),
            maxAmount: max === null || max === undefined ? null : round2(max),
            ...(data.source && { source: data.source }),
        })
        return toDTO(rule)
    }

    async delete(userId: string, id: string): Promise<void> {
        await this.findOwn(userId, id)
        await this.categoryRuleRepository.delete(id)
    }
}
