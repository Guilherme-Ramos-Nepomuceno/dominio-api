export type SuggestionSource = 'RULE' | 'HISTORY' | 'MERCHANT' | 'PLUGGY' | 'DICTIONARY'
export type SuggestionConfidence = 'HIGH' | 'MEDIUM' | 'LOW'

export interface CategorySuggestion {
    categoryId: string
    source: SuggestionSource
    confidence: SuggestionConfidence
    // Só na fonte RULE: a regra que decidiu (pra contar hits).
    ruleId?: string
}

export interface SuggestionInput {
    // Descrição crua do banco (originalDescription) — ou a descrição digitada,
    // quando não há original (lançamento manual).
    description: string
    // Quando informado, só sugere categoria do mesmo tipo (receita/despesa).
    type?: 'INCOME' | 'EXPENSE'
    // Valor — regra com faixa de valor só vale quando ele é conhecido.
    amount?: number | null
    // Categoria crua da Pluggy (fila de sincronização), fonte PLUGGY.
    pluggyCategory?: string | null
}

// Categoria aplicada sozinha num lançamento novo sem categoria (só confiança
// alta: RULE ou HISTORY).
export interface AutoCategory {
    categoryId: string
    categorizedBy: 'RULE' | 'HISTORY'
    ruleId?: string
}

export interface RuleSuggestion {
    merchantKey: string
    categoryId: string
    // Como mostrar o comerciante na pergunta ("Sempre colocar <label> em <categoria>?").
    label: string
}

export interface RuleConflict {
    ruleId: string
    merchantKey: string
    // Categoria ATUAL da regra (a que a pessoa acabou de trocar).
    categoryId: string
}

export interface PluggyCategoryMapEntryDTO {
    pluggyCategory: string
    categoryId: string | null
    // LEARNED = confirmado pela pessoa na fila; DEFAULT = mapa padrão por nome.
    source: 'LEARNED' | 'DEFAULT'
}

export interface SuggestionResult {
    suggestion: CategorySuggestion | null
    // Nome que a pessoa deu da última vez pra MESMA descrição crua (só no
    // match exato — por comerciante o nome muda a cada compra).
    suggestedDescription: string | null
}

export interface SuggestEndpointResponse {
    suggestion: CategorySuggestion | null
    // Até 3 categoryIds mais usados pela conta no mesmo tipo — priorizando o
    // mesmo dia da semana e faixa de horário (atalhos do lançamento rápido).
    frequent: string[]
}

export interface ICategorizationUseCase {
    // Uma sugestão por item, na mesma ordem da entrada — em lote, com um
    // número fixo de consultas independente do tamanho da lista.
    suggestMany(userId: string, items: SuggestionInput[]): Promise<SuggestionResult[]>
    suggest(userId: string, description: string, type?: 'INCOME' | 'EXPENSE'): Promise<CategorySuggestion | null>
    frequentCategories(userId: string, type: 'INCOME' | 'EXPENSE', now?: Date): Promise<string[]>
    // Sugestão de confiança alta (RULE/HISTORY) pra aplicar sozinha; conta o hit da regra.
    autoCategorize(userId: string, input: SuggestionInput): Promise<AutoCategory | null>
    recordRuleHits(ruleIds: string[]): Promise<void>
    // Duas últimas classificações manuais do comerciante na mesma categoria e
    // nenhuma regra pra ele ainda → pergunta se vira regra.
    ruleSuggestionFor(userId: string, merchantKey: string | null, categoryId: string, label: string): Promise<RuleSuggestion | null>
    // Lançamento classificado por regra mudou de categoria → qual regra era.
    ruleConflictFor(userId: string, transaction: { merchantKey: string | null; amount: number; categoryId: string | null; type: 'INCOME' | 'EXPENSE' }): Promise<RuleConflict | null>
    learnPluggyCategory(userId: string, pluggyCategory: string, categoryId: string): Promise<void>
    listPluggyCategoryMap(userId: string): Promise<PluggyCategoryMapEntryDTO[]>
    setPluggyCategoryMap(userId: string, pluggyCategory: string, categoryId: string | null): Promise<PluggyCategoryMapEntryDTO[]>
}
