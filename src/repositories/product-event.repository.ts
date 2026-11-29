import { injectable } from 'tsyringe'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma'
import {
    IProductEventRepository,
    EventProperties,
    ListEventsFilters,
    WeeklyEventStats,
    WeeklyCount,
} from '../types/protocols/product-event-repository.protocol'

// Semana começando na segunda, no fuso de Brasília — `createdAt` é gravado
// em UTC (timestamp sem fuso), então converte antes de truncar.
const WEEK_OF = (column: string) =>
    Prisma.raw(`to_char(date_trunc('week', ("${column}" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD')`)

// Categorizado "depois" de criado: folga pra diferença de relógio entre a API
// (que grava categorizedAt) e o banco (que grava createdAt).
const CREATED_WITH_CATEGORY_TOLERANCE = Prisma.raw(`interval '1 minute'`)

// Lançamento de conta real (fora do modo demo), para as métricas do painel.
const NOT_DEMO_USER = Prisma.raw(`"userId" NOT IN (SELECT id FROM "User" WHERE "isDemo")`)

@injectable()
export class ProductEventRepository implements IProductEventRepository {
    // Conta demo não gera evento (PRD-002, 5.9): o INSERT só acontece se a
    // conta for real, então nenhuma métrica do painel conta visitante do demo.
    async create(userId: string, name: string, properties?: EventProperties): Promise<void> {
        const props = properties ? JSON.stringify(properties) : null
        await prisma.$executeRaw`
            INSERT INTO "ProductEvent" (id, "userId", name, properties, "createdAt")
            SELECT ${randomUUID()}, u.id, ${name}, ${props}::jsonb, now()
            FROM "User" u WHERE u.id = ${userId} AND NOT u."isDemo"`
    }

    async list(filters: ListEventsFilters) {
        const createdAt: Prisma.DateTimeFilter = {}
        if (filters.from) createdAt.gte = filters.from
        if (filters.to) createdAt.lte = filters.to

        return prisma.productEvent.findMany({
            where: {
                ...(filters.name ? { name: filters.name } : {}),
                ...(filters.from || filters.to ? { createdAt } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: filters.limit,
        })
    }

    async count(name: string, since: Date, property?: { key: string; equals: Prisma.InputJsonValue }) {
        return prisma.productEvent.count({
            where: {
                name,
                createdAt: { gte: since },
                ...(property ? { properties: { path: [property.key], equals: property.equals } } : {}),
            },
        })
    }

    async weeklyEventStats(since: Date): Promise<WeeklyEventStats[]> {
        const rows = await prisma.$queryRaw<Array<{ week: string; active_users: bigint; quick_adds: bigint; inbox_categorized: Prisma.Decimal | number | null }>>`
            SELECT ${WEEK_OF('createdAt')} AS week,
                   COUNT(DISTINCT "userId") FILTER (WHERE name = 'app_opened') AS active_users,
                   COUNT(*) FILTER (WHERE name = 'transaction_created' AND properties->>'source' = 'quick') AS quick_adds,
                   COALESCE(SUM(CASE WHEN name = 'inbox_categorized' AND jsonb_typeof(properties->'count') = 'number'
                                     THEN (properties->>'count')::numeric ELSE 0 END), 0) AS inbox_categorized
            FROM "ProductEvent"
            WHERE "createdAt" >= ${since}
            GROUP BY 1`
        return rows.map((r) => ({
            week: r.week,
            activeUsers: Number(r.active_users),
            quickAdds: Number(r.quick_adds),
            inboxCategorized: Number(r.inbox_categorized ?? 0),
        }))
    }

    async weeklyNewUsers(since: Date): Promise<WeeklyCount[]> {
        const rows = await prisma.$queryRaw<Array<{ week: string; count: bigint }>>`
            SELECT ${WEEK_OF('createdAt')} AS week, COUNT(*) AS count
            FROM "User"
            WHERE "createdAt" >= ${since} AND NOT "isDemo"
            GROUP BY 1`
        return rows.map((r) => ({ week: r.week, count: Number(r.count) }))
    }

    async weeklyTransactionsCreated(since: Date): Promise<WeeklyCount[]> {
        const rows = await prisma.$queryRaw<Array<{ week: string; count: bigint }>>`
            SELECT ${WEEK_OF('createdAt')} AS week, COUNT(*) AS count
            FROM "Transaction"
            WHERE "createdAt" >= ${since} AND ${NOT_DEMO_USER}
            GROUP BY 1`
        return rows.map((r) => ({ week: r.week, count: Number(r.count) }))
    }

    async inboxSnapshot() {
        const [uncategorized, users] = await Promise.all([
            prisma.transaction.count({
                where: { categoryId: null, status: { not: 'CANCELLED' }, type: { in: ['EXPENSE', 'INCOME'] }, user: { isDemo: false } },
            }),
            prisma.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(DISTINCT "userId") AS count FROM "Transaction" WHERE ${NOT_DEMO_USER}`,
        ])
        return { uncategorized, usersWithTransactions: Number(users[0]?.count ?? 0) }
    }

    async inboxCohort(from: Date, to: Date) {
        const rows = await prisma.$queryRaw<Array<{ entered: bigint; within: bigint }>>`
            SELECT
                COUNT(*) FILTER (
                    WHERE "categoryId" IS NULL OR "categorizedAt" > "createdAt" + ${CREATED_WITH_CATEGORY_TOLERANCE}
                ) AS entered,
                COUNT(*) FILTER (
                    WHERE "categoryId" IS NOT NULL
                      AND "categorizedAt" > "createdAt" + ${CREATED_WITH_CATEGORY_TOLERANCE}
                      AND "categorizedAt" <= "createdAt" + interval '7 days'
                ) AS within
            FROM "Transaction"
            WHERE "createdAt" >= ${from} AND "createdAt" < ${to} AND status <> 'CANCELLED' AND ${NOT_DEMO_USER}`
        return { entered: Number(rows[0]?.entered ?? 0), categorizedWithin7Days: Number(rows[0]?.within ?? 0) }
    }

    async suggestionAcceptance(since: Date) {
        const rows = await prisma.$queryRaw<Array<{ total: Prisma.Decimal | number | null; accepted: Prisma.Decimal | number | null }>>`
            SELECT COALESCE(SUM((properties->>'count')::numeric), 0) AS total,
                   COALESCE(SUM(CASE WHEN properties->>'acceptedSuggestion' = 'true'
                                     THEN (properties->>'count')::numeric ELSE 0 END), 0) AS accepted
            FROM "ProductEvent"
            WHERE name = 'inbox_categorized'
              AND "createdAt" >= ${since}
              AND jsonb_typeof(properties->'count') = 'number'`
        return { total: Number(rows[0]?.total ?? 0), accepted: Number(rows[0]?.accepted ?? 0) }
    }

    // --- Uso por pessoa e visão geral ---

    async peopleActivity(now: Date) {
        const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
        const rows = await prisma.$queryRaw<Array<{
            id: string
            name: string | null
            email: string
            created_at: Date
            last_seen: Date | null
            events_30d: bigint | null
            weeks_active: bigint | null
            opened_app: boolean | null
            has_transaction: boolean
            plan_confirmed: boolean
        }>>`
            SELECT u.id, u.name, u.email, u."createdAt" AS created_at,
                   e.last_seen, e.events_30d, e.weeks_active, e.opened_app,
                   EXISTS (SELECT 1 FROM "Transaction" t WHERE t."userId" = u.id) AS has_transaction,
                   (EXISTS (SELECT 1 FROM "MonthPlan" p WHERE p."userId" = u.id AND p.status IN ('CONFIRMED', 'CLOSED'))
                    OR EXISTS (SELECT 1 FROM "ProductEvent" pe WHERE pe."userId" = u.id AND pe.name = 'plan_confirmed')) AS plan_confirmed
            FROM "User" u
            LEFT JOIN (
                SELECT "userId",
                       MAX("createdAt") AS last_seen,
                       COUNT(*) FILTER (WHERE "createdAt" >= ${since30}) AS events_30d,
                       COUNT(DISTINCT ${WEEK_OF('createdAt')}) AS weeks_active,
                       BOOL_OR(name = 'app_opened') AS opened_app
                FROM "ProductEvent"
                GROUP BY "userId"
            ) e ON e."userId" = u.id
            WHERE u."accountType" = 'PERSONAL' AND NOT u."isDemo"`
        return rows.map((r) => ({
            id: r.id,
            name: r.name,
            email: r.email,
            createdAt: r.created_at,
            lastSeen: r.last_seen,
            events30d: Number(r.events_30d ?? 0),
            weeksActive: Number(r.weeks_active ?? 0),
            // Qualquer evento conta como ter aberto o app (o app_opened é por sessão).
            openedApp: !!r.opened_app || r.last_seen !== null,
            hasTransaction: r.has_transaction,
            planConfirmed: r.plan_confirmed,
        }))
    }

    async distinctActiveSince(since: Date): Promise<number> {
        const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
            SELECT COUNT(DISTINCT "userId") AS count FROM "ProductEvent" WHERE "createdAt" >= ${since}`
        return Number(rows[0]?.count ?? 0)
    }

    async distinctActiveBetween(from: Date, to: Date): Promise<number> {
        const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
            SELECT COUNT(DISTINCT "userId") AS count FROM "ProductEvent" WHERE "createdAt" >= ${from} AND "createdAt" < ${to}`
        return Number(rows[0]?.count ?? 0)
    }

    async weeklyDistinctActive(since: Date): Promise<WeeklyCount[]> {
        const rows = await prisma.$queryRaw<Array<{ week: string; count: bigint }>>`
            SELECT ${WEEK_OF('createdAt')} AS week, COUNT(DISTINCT "userId") AS count
            FROM "ProductEvent"
            WHERE "createdAt" >= ${since}
            GROUP BY 1`
        return rows.map((r) => ({ week: r.week, count: Number(r.count) }))
    }

    async guideEvents() {
        const rows = await prisma.$queryRaw<Array<{ user_id: string; name: string; tour: string | null; step: string | null; created_at: Date }>>`
            SELECT "userId" AS user_id, name, properties->>'tour' AS tour, properties->>'step' AS step, "createdAt" AS created_at
            FROM "ProductEvent"
            WHERE name IN ('guide_step_shown', 'guide_finished', 'guide_skipped')`
        return rows.map((r) => ({ userId: r.user_id, name: r.name, tour: r.tour, step: r.step, createdAt: r.created_at }))
    }

    async screenViews(since: Date) {
        const rows = await prisma.$queryRaw<Array<{ screen: string; views: bigint; users: bigint }>>`
            SELECT properties->>'screen' AS screen, COUNT(*) AS views, COUNT(DISTINCT "userId") AS users
            FROM "ProductEvent"
            WHERE name = 'screen_viewed' AND "createdAt" >= ${since} AND properties->>'screen' IS NOT NULL
            GROUP BY 1
            ORDER BY views DESC`
        return rows.map((r) => ({ screen: r.screen, views: Number(r.views), users: Number(r.users) }))
    }

    async actionCounts(since: Date, names: string[]) {
        if (names.length === 0) return []
        const rows = await prisma.$queryRaw<Array<{ name: string; source: string | null; count: bigint; users: bigint }>>`
            SELECT name, properties->>'source' AS source, COUNT(*) AS count, COUNT(DISTINCT "userId") AS users
            FROM "ProductEvent"
            WHERE "createdAt" >= ${since} AND name IN (${Prisma.join(names)})
            GROUP BY 1, 2`
        return rows.map((r) => ({ name: r.name, source: r.source, count: Number(r.count), users: Number(r.users) }))
    }

    // Sinais de demanda (PRD-002, 3.1). Conta PESSOAS (contas pessoais), fora
    // os e-mails de admin: o autor usando o próprio app não é demanda.
    async demandSignals(excludeEmails: string[]) {
        const emails = excludeEmails.length > 0 ? excludeEmails : ['']
        const [row] = await prisma.$queryRaw<Array<{ closed_second_month: bigint; bank_direct_interest: bigint; demo_converted: bigint }>>`
            WITH people AS (
                SELECT u.id, u."familyId" FROM "User" u
                WHERE u."accountType" = 'PERSONAL' AND NOT u."isDemo" AND u.email <> ALL(${emails}::text[])
            ),
            closed AS (
                SELECT p."userId", COUNT(*) AS n FROM "MonthPlan" p WHERE p.status = 'CLOSED' GROUP BY p."userId"
            ),
            couple_closed AS (
                SELECT c."familyId", COUNT(*) AS n
                FROM "MonthPlan" p JOIN "User" c ON c.id = p."userId"
                WHERE p.status = 'CLOSED' AND c."accountType" = 'COUPLE'
                GROUP BY c."familyId"
            )
            SELECT
                (SELECT COUNT(*) FROM people pe
                   LEFT JOIN closed cl ON cl."userId" = pe.id
                   LEFT JOIN couple_closed cc ON cc."familyId" = pe."familyId"
                  WHERE COALESCE(cl.n, 0) >= 2 OR COALESCE(cc.n, 0) >= 2) AS closed_second_month,
                (SELECT COUNT(*) FROM "User" u JOIN people pe ON pe.id = u.id
                  WHERE u."bankDirectInterestAt" IS NOT NULL) AS bank_direct_interest,
                (SELECT COUNT(DISTINCT e."userId") FROM "ProductEvent" e JOIN people pe ON pe.id = e."userId"
                  WHERE e.name = 'demo_converted') AS demo_converted`
        return {
            closedSecondMonth: Number(row?.closed_second_month ?? 0),
            bankDirectInterest: Number(row?.bank_direct_interest ?? 0),
            demoConverted: Number(row?.demo_converted ?? 0),
        }
    }
}
