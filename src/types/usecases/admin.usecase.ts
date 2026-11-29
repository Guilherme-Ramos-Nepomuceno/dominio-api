import { EventProperties, ListEventsFilters } from '../protocols/product-event-repository.protocol'

export interface AdminWeeklyMetricsDTO {
    weekStart: string // YYYY-MM-DD (segunda-feira, horário de Brasília)
    activeUsers: number
    newUsers: number
    transactionsCreated: number
    quickAdds: number
    inboxCategorized: number
}

export interface AdminMetricsDTO {
    weekly: AdminWeeklyMetricsDTO[]
    inbox: {
        currentUncategorized: number
        avgUncategorizedPerUser: number
        categorizedWithin7DaysPct: number | null
    }
    suggestions: {
        acceptedPct: number | null
    }
    pluggy: {
        syncsLast7Days: number
        autoSyncsLast7Days: number
        skippedLast7Days: number
        failuresLast7Days: number
    }
}

export interface AdminEventDTO {
    id: string
    userId: string
    name: string
    properties: EventProperties | null
    createdAt: string
}

export interface DemandSignalDTO {
    value: number
    // Meta que abre a conversa sobre cobrança (null = só acompanhar).
    target: number | null
}

export interface AdminOverviewDTO {
    generatedAt: string
    // PRD-002, 3.1: o que decide abrir o PRD de cobrança. Qualquer meta
    // atingida já basta (`reached`).
    demand: {
        closedSecondMonth: DemandSignalDTO
        bankDirectInterest: DemandSignalDTO
        demoConverted: DemandSignalDTO
        reached: boolean
    }
    people: {
        total: number
        activeToday: number
        active7d: number
        activePrev7d: number
        active30d: number
        newLast7d: number
        byStatus: Record<'ACTIVE' | 'COOLING' | 'STOPPED' | 'NEVER', number>
    }
    weekly: Array<{ weekStart: string; active: number; newUsers: number }>
    funnel: Array<{ key: string; label: string; count: number; stoppedHere: number }>
    guide: Array<{
        tour: string
        started: number
        finished: number
        skipped: number
        inProgress: number
        stoppedAt: Array<{ step: string; count: number }>
        skippedAt: Array<{ step: string; count: number }>
    }>
    // Últimos 30 dias.
    screens: Array<{ screen: string; views: number; users: number }>
    actions: Array<{ key: string; count: number; users: number }>
    persons: Array<{
        id: string
        firstName: string
        maskedEmail: string
        createdAt: string
        lastSeen: string | null
        events30d: number
        weeksActive: number
        status: 'ACTIVE' | 'COOLING' | 'STOPPED' | 'NEVER'
        stage: string
    }>
}

export interface IAdminUseCase {
    isAdmin(userId: string): Promise<boolean>
    getMetrics(weeks: number, now?: Date): Promise<AdminMetricsDTO>
    getOverview(weeks: number, now?: Date): Promise<AdminOverviewDTO>
    listEvents(filters: ListEventsFilters): Promise<AdminEventDTO[]>
}
