export type SuggestionSource = 'HISTORY' | 'MERCHANT'
export type SuggestionConfidence = 'HIGH' | 'MEDIUM' | 'LOW'

export interface CategorySuggestion {
    categoryId: string
    source: SuggestionSource
    confidence: SuggestionConfidence
}

export interface SuggestionInput {
    // Descrição crua do banco (originalDescription) — ou a descrição digitada,
    // quando não há original (lançamento manual).
    description: string
    // Quando informado, só sugere categoria do mesmo tipo (receita/despesa).
    type?: 'INCOME' | 'EXPENSE'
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
}
