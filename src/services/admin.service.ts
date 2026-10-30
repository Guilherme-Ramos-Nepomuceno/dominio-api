import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { env } from '../config/env'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IProductEventRepository, ListEventsFilters, EventProperties } from '../types/protocols/product-event-repository.protocol'
import { IAdminUseCase, AdminMetricsDTO, AdminEventDTO } from '../types/usecases/admin.usecase'

const DAY_MS = 24 * 60 * 60 * 1000
// Brasil sem horário de verão desde 2019 — UTC-3 fixo. Usado só pra achar a
// segunda-feira "de Brasília" das semanas do painel (o SQL usa o mesmo fuso).
const BRT_OFFSET_MS = 3 * 60 * 60 * 1000
// Coorte da métrica "categorizado em até 7 dias": lançamentos criados entre
// 37 e 7 dias atrás (todos já tiveram a semana inteira pra serem resolvidos).
const COHORT_START_DAYS = 37
const COHORT_END_DAYS = 7

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits

function ymd(date: Date): string {
    return date.toISOString().slice(0, 10)
}

// Segundas-feiras (horário de Brasília) das últimas `weeks` semanas, da mais
// antiga pra mais recente, + o instante UTC em que a primeira começa.
export function lastWeekStarts(weeks: number, now: Date): { keys: string[]; since: Date } {
    const local = new Date(now.getTime() - BRT_OFFSET_MS)
    const daysSinceMonday = (local.getUTCDay() + 6) % 7
    const currentMonday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMonday)

    const keys: string[] = []
    for (let i = weeks - 1; i >= 0; i--) keys.push(ymd(new Date(currentMonday - i * 7 * DAY_MS)))

    const firstMonday = currentMonday - (weeks - 1) * 7 * DAY_MS
    return { keys, since: new Date(firstMonday + BRT_OFFSET_MS) }
}

@injectable()
export class AdminService implements IAdminUseCase {
    constructor(
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.ProductEventRepository)
        private productEventRepository: IProductEventRepository,
    ) { }

    // Admin é por e-mail (ADMIN_EMAILS), sempre do usuário que fez login —
    // nunca da conta do casal selecionada no header.
    async isAdmin(userId: string): Promise<boolean> {
        if (env.ADMIN_EMAILS.length === 0) return false
        const user = await this.userRepository.findById(userId)
        if (!user) return false
        return env.ADMIN_EMAILS.includes(user.email.trim().toLowerCase())
    }

    async getMetrics(weeks: number, now: Date = new Date()): Promise<AdminMetricsDTO> {
        const { keys, since } = lastWeekStarts(weeks, now)
        const last7Days = new Date(now.getTime() - 7 * DAY_MS)

        const [
            eventStats,
            newUsers,
            transactionsCreated,
            snapshot,
            cohort,
            acceptance,
            syncs,
            autoSyncs,
            skipped,
            failures,
        ] = await Promise.all([
            this.productEventRepository.weeklyEventStats(since),
            this.productEventRepository.weeklyNewUsers(since),
            this.productEventRepository.weeklyTransactionsCreated(since),
            this.productEventRepository.inboxSnapshot(),
            this.productEventRepository.inboxCohort(new Date(now.getTime() - COHORT_START_DAYS * DAY_MS), new Date(now.getTime() - COHORT_END_DAYS * DAY_MS)),
            this.productEventRepository.suggestionAcceptance(since),
            this.productEventRepository.count('pluggy_sync_completed', last7Days),
            this.productEventRepository.count('pluggy_sync_completed', last7Days, { key: 'auto', equals: true }),
            this.productEventRepository.count('pluggy_sync_skipped', last7Days),
            this.productEventRepository.count('pluggy_sync_failed', last7Days),
        ])

        const eventsByWeek = new Map(eventStats.map((e) => [e.week, e]))
        const newUsersByWeek = new Map(newUsers.map((e) => [e.week, e.count]))
        const transactionsByWeek = new Map(transactionsCreated.map((e) => [e.week, e.count]))

        return {
            weekly: keys.map((week) => ({
                weekStart: week,
                activeUsers: eventsByWeek.get(week)?.activeUsers ?? 0,
                newUsers: newUsersByWeek.get(week) ?? 0,
                transactionsCreated: transactionsByWeek.get(week) ?? 0,
                quickAdds: eventsByWeek.get(week)?.quickAdds ?? 0,
                inboxCategorized: eventsByWeek.get(week)?.inboxCategorized ?? 0,
            })),
            inbox: {
                currentUncategorized: snapshot.uncategorized,
                avgUncategorizedPerUser: snapshot.usersWithTransactions > 0 ? round(snapshot.uncategorized / snapshot.usersWithTransactions, 2) : 0,
                categorizedWithin7DaysPct: cohort.entered > 0 ? round((cohort.categorizedWithin7Days / cohort.entered) * 100, 1) : null,
            },
            suggestions: {
                acceptedPct: acceptance.total > 0 ? round((acceptance.accepted / acceptance.total) * 100, 1) : null,
            },
            pluggy: {
                syncsLast7Days: syncs,
                autoSyncsLast7Days: autoSyncs,
                skippedLast7Days: skipped,
                failuresLast7Days: failures,
            },
        }
    }

    async listEvents(filters: ListEventsFilters): Promise<AdminEventDTO[]> {
        const events = await this.productEventRepository.list(filters)
        return events.map((e) => ({
            id: e.id,
            userId: e.userId,
            name: e.name,
            properties: (e.properties as EventProperties | null) ?? null,
            createdAt: e.createdAt.toISOString(),
        }))
    }
}
