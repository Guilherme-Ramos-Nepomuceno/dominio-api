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

export interface PersonActivityRow {
    id: string
    name: string | null
    email: string
    createdAt: Date
    lastSeen: Date | null
    events30d: number
    weeksActive: number
    openedApp: boolean
    hasTransaction: boolean
    planConfirmed: boolean
}

export interface IProductEventRepository {
    // Não grava nada para conta demo (PRD-002, 5.9).
    create(userId: string, name: string, properties?: EventProperties): Promise<void>
    list(filters: ListEventsFilters): Promise<ProductEvent[]>
    // Quantos eventos com esse nome desde `since` — `property` opcional filtra por
    // uma propriedade (ex: { auto: true }).
    count(name: string, since: Date, property?: { key: string; equals: Prisma.InputJsonValue }): Promise<number>

    // --- Uso por pessoa e visão geral (painel de admin) ---
    // Contas pessoais com a atividade de cada uma (sem valores nem descrições).
    peopleActivity(now: Date): Promise<PersonActivityRow[]>
    // Pessoas distintas com algum evento desde cada instante.
    distinctActiveSince(since: Date): Promise<number>
    distinctActiveBetween(from: Date, to: Date): Promise<number>
    weeklyDistinctActive(since: Date): Promise<WeeklyCount[]>
    guideEvents(): Promise<Array<{ userId: string; name: string; tour: string | null; step: string | null; createdAt: Date }>>
    screenViews(since: Date): Promise<Array<{ screen: string; views: number; users: number }>>
    actionCounts(since: Date, names: string[]): Promise<Array<{ name: string; source: string | null; count: number; users: number }>>
    // Sinais de demanda (PRD-002, 3.1): pessoas, fora os e-mails informados.
    demandSignals(excludeEmails: string[]): Promise<{ closedSecondMonth: number; bankDirectInterest: number; demoConverted: number }>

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
