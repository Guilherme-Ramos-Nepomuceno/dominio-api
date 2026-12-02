// Tudo o que a conta tem, como saiu do banco (ver DataExportRepository). Os
// campos sensíveis já vêm de fora pelos `select` do repositório.
export interface RawAccountData {
    user: { id: string; name: string | null; email: string; accountType: string; familyId: string | null; createdAt: Date; updatedAt: Date; bankDirectInterestAt: Date | null }
    settings: unknown
    cards: unknown[]
    categories: unknown[]
    categoryGroups: unknown[]
    transactions: unknown[]
    goals: unknown[]
    savingsGoals: unknown[]
    monthPlans: unknown[]
    wishes: unknown[]
    weekLeftoverSaves: unknown[]
    categoryRules: unknown[]
    pluggyCategoryMap: unknown[]
    pluggyIgnoredTransactions: unknown[]
    pushSubscriptions: unknown[]
    notificationLogs: unknown[]
    productEvents: unknown[]
    pluggyConnection: { createdAt: Date; items: unknown[] } | null
    family: { name: string; coupleSplitMode: string; createdAt: Date; settlements: unknown[] } | null
    savingsAdjustments: unknown[]
    // Sem a chave: só provedor, modelo, final da chave e quando aceitou enviar os dados.
    aiConnection: unknown | null
    assistantConversations: unknown[]
    mcpAccesses: unknown[]
}

export interface IDataExportRepository {
    collect(userId: string): Promise<RawAccountData | null>
}
