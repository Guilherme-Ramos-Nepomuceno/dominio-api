// Regras sugeridas a partir do histórico: comerciante que a pessoa já
// classificou à mão, sempre na mesma categoria, vira candidato a "sempre
// colocar <comerciante> em <categoria>" — entra como regra só quando ela
// confirma na tela de Regras.

export interface ManualCategorization {
    merchantKey: string
    categoryId: string
    description: string
}

export interface RuleSuggestionCandidate {
    merchantKey: string
    categoryId: string
    label: string // descrição mais recente, para mostrar
    count: number // quantas vezes foi classificado nessa categoria
}

// Mínimo de classificações iguais e quantas das mais recentes precisam bater.
export const SUGGESTION_MIN_COUNT = 2
export const SUGGESTION_RECENT_WINDOW = 5
export const SUGGESTION_LIMIT = 15

// `rows` mais recentes primeiro.
export function buildRuleSuggestions(
    rows: ManualCategorization[],
    options: { ruleKeys: Set<string>; dismissedKeys: Set<string>; validCategoryIds: Set<string> },
): RuleSuggestionCandidate[] {
    const byKey = new Map<string, ManualCategorization[]>()
    for (const row of rows) {
        if (options.ruleKeys.has(row.merchantKey) || options.dismissedKeys.has(row.merchantKey)) continue
        const list = byKey.get(row.merchantKey) ?? []
        list.push(row)
        byKey.set(row.merchantKey, list)
    }

    const result: RuleSuggestionCandidate[] = []
    for (const [merchantKey, list] of byKey) {
        const recent = list.slice(0, SUGGESTION_RECENT_WINDOW)
        const categoryId = recent[0].categoryId
        // Mudou de categoria entre as recentes: a pessoa ainda não decidiu.
        if (recent.some((r) => r.categoryId !== categoryId)) continue
        if (!options.validCategoryIds.has(categoryId)) continue
        const count = list.filter((r) => r.categoryId === categoryId).length
        if (count < SUGGESTION_MIN_COUNT) continue
        result.push({ merchantKey, categoryId, label: recent[0].description, count })
    }

    return result
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
        .slice(0, SUGGESTION_LIMIT)
}
