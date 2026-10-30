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

export interface IAdminUseCase {
    isAdmin(userId: string): Promise<boolean>
    getMetrics(weeks: number, now?: Date): Promise<AdminMetricsDTO>
    listEvents(filters: ListEventsFilters): Promise<AdminEventDTO[]>
}
