export interface CategoryRuleDTO {
    id: string
    merchantKey: string
    categoryId: string
    minAmount: number | null
    maxAmount: number | null
    source: 'LEARNED' | 'MANUAL'
    hits: number
    createdAt: string
    updatedAt: string
}

export interface CreateCategoryRuleDTO {
    // Um dos dois: a chave já normalizada (vinda de ruleSuggestion) ou uma
    // descrição qualquer do comerciante — as duas passam por normalizeMerchantKey.
    merchantKey?: string
    description?: string
    categoryId: string
    minAmount?: number | null
    maxAmount?: number | null
    source?: 'LEARNED' | 'MANUAL'
}

export type UpdateCategoryRuleDTO = Partial<CreateCategoryRuleDTO>

export interface RuleSuggestionDTO {
    merchantKey: string
    categoryId: string
    label: string
    count: number
}

export interface GenericTermsDTO {
    // Lista em uso na conta (a gravada ou a padrão).
    terms: string[]
    isDefault: boolean
    defaults: string[]
}

export interface ICategoryRuleUseCase {
    list(userId: string): Promise<CategoryRuleDTO[]>
    // Comerciantes já classificados à mão sempre na mesma categoria (sem regra).
    suggestions(userId: string): Promise<RuleSuggestionDTO[]>
    dismissSuggestion(userId: string, merchantKey: string): Promise<void>
    // Termos genéricos da conta (não juntam lançamentos nem viram regra).
    getGenericTerms(userId: string): Promise<GenericTermsDTO>
    setGenericTerms(userId: string, terms: string[] | null): Promise<GenericTermsDTO>
    create(userId: string, data: CreateCategoryRuleDTO): Promise<CategoryRuleDTO>
    update(userId: string, id: string, data: UpdateCategoryRuleDTO): Promise<CategoryRuleDTO>
    delete(userId: string, id: string): Promise<void>
}
