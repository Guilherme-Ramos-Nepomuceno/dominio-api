import { Prisma, ProductEvent } from '@prisma/client'

export type EventProperties = Record<string, string | number | boolean | null>

export interface ListEventsFilters {
    name?: string
    from?: Date
    to?: Date
    limit: number
}

export interface WeeklyEventStats {
    week: string // YYYY-MM-DD da segunda-feira (horário de Brasília)
    activeUsers: number
    quickAdds: number
    inboxCategorized: number
}

export interface WeeklyCount {
    week: string
    count: number
}

export interface IProductEventRepository {
    create(userId: string, name: string, properties?: EventProperties): Promise<ProductEvent>
    list(filters: ListEventsFilters): Promise<ProductEvent[]>
    // Quantos eventos com esse nome desde `since` — `property` opcional filtra por
    // uma propriedade (ex: { auto: true }).
    count(name: string, since: Date, property?: { key: string; equals: Prisma.InputJsonValue }): Promise<number>

    // --- Agregados do painel de admin (nunca devolvem dados individuais) ---
    weeklyEventStats(since: Date): Promise<WeeklyEventStats[]>
    weeklyNewUsers(since: Date): Promise<WeeklyCount[]>
    weeklyTransactionsCreated(since: Date): Promise<WeeklyCount[]>
    // Lançamentos sem categoria hoje (todas as contas) e quantas contas têm
    // pelo menos um lançamento — base da média por usuário.
    inboxSnapshot(): Promise<{ uncategorized: number; usersWithTransactions: number }>
    // Coorte de lançamentos criados em [from, to): quantos passaram pela caixa
    // de entrada (criados sem categoria) e quantos desses foram categorizados
    // em até 7 dias.
    inboxCohort(from: Date, to: Date): Promise<{ entered: number; categorizedWithin7Days: number }>
    // Soma de `count` dos eventos inbox_categorized desde `since` — total e
    // os que aceitaram a sugestão.
    suggestionAcceptance(since: Date): Promise<{ total: number; accepted: number }>
}
