import { addDays, daysInclusive, parseISODate, round2, toISODate } from './plan-period'

// Vitórias (reforço positivo) das telas "Minha semana" e "Planejar mês".
// Tudo puro e determinístico: cada vitória sai de um dado real e tem um
// limiar explícito — sem dado, sem vitória (a tela mostra um incentivo neutro).

export type WinKind =
    | 'DAYS_UNDER'
    | 'CATEGORY_BELOW_AVG'
    | 'LOGGING_STREAK'
    | 'INBOX_ZERO'
    | 'WISH_NOW_FITS'
    | 'WEEK_UNDER'
    | 'WEEKS_STREAK'
    | 'PLAN_CONFIRMED'
    | 'GROUP_UNDER'
    | 'WISH_BOUGHT_IN_PLAN'

export interface Win {
    id: string
    kind: WinKind
    title: string
    detail: string | null
    value: number | null
    // Menor = mais importante.
    priority: number
}

export type DayStatus = 'UNDER' | 'OVER' | 'NO_SPEND' | 'FUTURE'
export type GroupPaceStatus = 'UNDER' | 'ON_TRACK' | 'OVER'

// Ordem de importância (menor primeiro). A semana passada no azul e a
// sequência vêm antes de "dias dentro do ideal"; o "mês organizado" é o
// último recurso — vale o mês inteiro, então só aparece se não houver nada
// mais recente para comemorar.
export const WIN_PRIORITY: Record<WinKind, number> = {
    WISH_BOUGHT_IN_PLAN: 10,
    WEEKS_STREAK: 12,
    WEEK_UNDER: 14,
    DAYS_UNDER: 20,
    GROUP_UNDER: 25,
    WISH_NOW_FITS: 28,
    CATEGORY_BELOW_AVG: 30,
    LOGGING_STREAK: 40,
    INBOX_ZERO: 50,
    PLAN_CONFIRMED: 60,
}

export const MAX_WINS_PER_SCOPE = 3
export const CATEGORY_MIN_SAVED = 20
export const CATEGORY_MIN_SAVED_RATIO = 0.15
// Comparar com a média proporcional no 1º/2º dia do mês é ruído.
export const AVERAGE_MIN_ELAPSED_DAYS = 3
export const LOGGING_STREAK_MIN = 3
export const GROUP_UNDER_MIN_ELAPSED = 0.3
export const GROUP_UNDER_RATIO = 0.9
export const GROUP_OVER_RATIO = 1.1
export const WISH_FITS_MIN_AGE_DAYS = 3

// "R$ 1.234" — sem centavos, espaço comum (não o nbsp do Intl).
export function moneyWhole(value: number): string {
    const formatted = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(Math.round(value))
    return formatted.replace(/\u00A0/g, ' ')
}

function win(kind: WinKind, key: string, title: string, detail: string | null, value: number | null): Win {
    return { id: `${kind}:${key}`, kind, title, detail, value, priority: WIN_PRIORITY[kind] }
}

// Ordena por prioridade (empate: maior valor primeiro), uma vitória por tipo
// (três "grupos abaixo" seguidos dizem menos que três coisas diferentes) e no
// máximo `max`.
export function pickWins(wins: Array<Win | null | undefined>, max = MAX_WINS_PER_SCOPE): Win[] {
    const sorted = wins
        .filter((w): w is Win => !!w)
        .sort((a, b) => a.priority - b.priority || (b.value ?? 0) - (a.value ?? 0) || a.id.localeCompare(b.id))
    const seen = new Set<WinKind>()
    const result: Win[] = []
    for (const w of sorted) {
        if (seen.has(w.kind)) continue
        seen.add(w.kind)
        result.push(w)
        if (result.length >= max) break
    }
    return result
}

// --- Semana ---

// Gasto variável de cada dia × o ideal por dia da semana. Sem gasto é um
// estado próprio (cinza), não "dentro do ideal" — mas conta como dia bom.
export function dayStatuses(days: Array<{ date: string; spent: number; isFuture: boolean }>, idealPerDay: number): Array<{ date: string; status: DayStatus }> {
    return days.map((d) => {
        if (d.isFuture) return { date: d.date, status: 'FUTURE' as const }
        if (d.spent <= 0) return { date: d.date, status: 'NO_SPEND' as const }
        return { date: d.date, status: d.spent <= idealPerDay + 1e-9 ? ('UNDER' as const) : ('OVER' as const) }
    })
}

// "N de M dias dentro do ideal": só dias já encerrados (antes de hoje) —
// hoje ainda pode mudar. Exige M ≥ 2 e N ≥ 1.
export function daysUnderWin(statuses: Array<{ date: string; status: DayStatus }>, referenceISO: string): Win | null {
    const past = statuses.filter((d) => d.status !== 'FUTURE' && d.date < referenceISO)
    if (past.length < 2) return null
    const good = past.filter((d) => d.status === 'UNDER' || d.status === 'NO_SPEND').length
    if (good < 1) return null
    const detail = good === past.length ? 'Todos os dias da semana até ontem no ritmo' : 'Dias encerrados desta semana'
    return win('DAYS_UNDER', referenceISO, `${good} de ${past.length} dias dentro do ideal`, detail, good)
}

// Semana acima do ritmo: quanto por dia (hoje incluído) até o fim da semana
// fecha dentro do limite. null se está no ritmo, se já não dá (nada
// disponível) ou se hoje é o último dia (aí é o fechamento).
export function weekRecovery(params: {
    paceStatus: 'UNDER' | 'ON_TRACK' | 'OVER'
    available: number
    reference: Date
    weekEnd: Date
}): { perDayToRecover: number; untilDate: string } | null {
    if (params.paceStatus !== 'OVER') return null
    if (params.available <= 0) return null
    const daysLeft = daysInclusive(params.reference, params.weekEnd)
    if (daysLeft <= 1) return null
    return { perDayToRecover: round2(params.available / daysLeft), untilDate: toISODate(params.weekEnd) }
}

// Preenchido no último dia da semana (o dia que fecha a semana).
export function weekClosed(params: { reference: Date; weekEnd: Date; limit: number; spent: number }): { closedUnder: boolean; leftover: number } | null {
    if (daysInclusive(params.reference, params.weekEnd) > 1) return null
    const closedUnder = params.limit > 0 && params.spent <= params.limit + 1e-9
    return { closedUnder, leftover: closedUnder ? round2(params.limit - params.spent) : 0 }
}

export function weekUnderWin(lastWeek: { spent: number; limit: number; hasPlan: boolean; weekStart: string } | null): Win | null {
    if (!lastWeek || !lastWeek.hasPlan || lastWeek.limit <= 0) return null
    const leftover = round2(lastWeek.limit - lastWeek.spent)
    if (leftover <= 0) return null
    return win('WEEK_UNDER', lastWeek.weekStart, 'Semana passada no azul', `Sobraram ${moneyWhole(leftover)} do limite`, leftover)
}

export function weeksStreakWin(streak: number, lastWeekLeftover: number | null, key: string): Win | null {
    if (streak < 2) return null
    const detail = lastWeekLeftover && lastWeekLeftover > 0 ? `Semana passada sobraram ${moneyWhole(lastWeekLeftover)}` : 'Cada semana dentro do limite'
    return win('WEEKS_STREAK', key, `${streak} semanas seguidas no azul`, detail, streak)
}

// Dias seguidos (até hoje, ou até ontem se hoje ainda não teve registro)
// com ao menos um lançamento criado. `createdDays` = "YYYY-MM-DD" no fuso do Brasil.
export function loggingStreak(createdDays: Iterable<string>, todayISO: string): number {
    const days = new Set(createdDays)
    const today = parseISODate(todayISO)
    if (!today) return 0
    let cursor = days.has(todayISO) ? today : addDays(today, -1)
    let count = 0
    while (days.has(toISODate(cursor))) {
        count++
        cursor = addDays(cursor, -1)
    }
    return count
}

export function loggingStreakWin(streak: number, todayISO: string): Win | null {
    if (streak < LOGGING_STREAK_MIN) return null
    return win('LOGGING_STREAK', todayISO, `Registrou gastos ${streak} dias seguidos`, 'Quem anota vê o ritmo de verdade', streak)
}

export function inboxZeroWin(params: { uncategorized: number; categorizedLast7Days: number; todayISO: string }): Win | null {
    if (params.uncategorized > 0 || params.categorizedLast7Days < 1) return null
    return win('INBOX_ZERO', params.todayISO, 'Caixa de entrada zerada', 'Todos os gastos com categoria', null)
}

// --- Mês ---

export interface CategorySaving {
    categoryId: string
    name: string
    saved: number
    // Média 3m proporcional ao trecho do período até hoje.
    expected: number
}

// Variável do período até hoje × média dos 3 meses anteriores proporcional
// aos dias decorridos. Só categorias com economia > 0 (maior primeiro).
export function categorySavings(params: {
    averages: Map<string, number>
    spentVariable: Map<string, number>
    names: Map<string, string>
    elapsedDays: number
    totalDays: number
}): CategorySaving[] {
    if (params.elapsedDays < AVERAGE_MIN_ELAPSED_DAYS || params.totalDays <= 0) return []
    const fraction = Math.min(1, params.elapsedDays / params.totalDays)
    const result: CategorySaving[] = []
    for (const [categoryId, average] of params.averages) {
        const name = params.names.get(categoryId)
        if (!name || average <= 0) continue
        const expected = round2(average * fraction)
        const saved = round2(expected - (params.spentVariable.get(categoryId) ?? 0))
        if (saved > 0) result.push({ categoryId, name, saved, expected })
    }
    return result.sort((a, b) => b.saved - a.saved || a.name.localeCompare(b.name, 'pt-BR'))
}

// A maior economia que passa nos dois limiares (≥ R$ 20 e ≥ 15% da média proporcional).
export function categoryBelowAverageWin(savings: CategorySaving[]): Win | null {
    const best = savings.find((s) => s.saved >= CATEGORY_MIN_SAVED && s.expected > 0 && s.saved / s.expected >= CATEGORY_MIN_SAVED_RATIO)
    if (!best) return null
    return win('CATEGORY_BELOW_AVG', best.categoryId, `${best.name} ${moneyWhole(best.saved)} abaixo da sua média`, 'Comparado ao mesmo trecho dos últimos 3 meses', best.saved)
}

// Status de cada grupo: variável gasto × variável planejado proporcional aos
// dias decorridos (o comprometido tem data certa, não "ritmo"). Estourar o
// planejado total é sempre OVER. remaining = planejado − gasto (total).
export function groupStatuses(
    groups: Array<{ id: string; kind: string; planned: number; plannedVariable: number; spent: number; spentVariable: number }>,
    fraction: number,
): Array<{ groupId: string; status: GroupPaceStatus; remaining: number }> {
    const result: Array<{ groupId: string; status: GroupPaceStatus; remaining: number }> = []
    for (const g of groups) {
        if (g.kind === 'WISHES') continue
        if (g.planned <= 0 && g.spent <= 0) continue
        const remaining = round2(g.planned - g.spent)
        let status: GroupPaceStatus
        if (g.spent > g.planned + 0.004) status = 'OVER'
        else if (g.plannedVariable <= 0) status = 'ON_TRACK'
        else {
            const expected = g.plannedVariable * Math.max(0, Math.min(1, fraction))
            if (g.spentVariable > expected * GROUP_OVER_RATIO && g.spentVariable > 0) status = 'OVER'
            else if (g.spentVariable <= expected * GROUP_UNDER_RATIO) status = 'UNDER'
            else status = 'ON_TRACK'
        }
        result.push({ groupId: g.id, status, remaining })
    }
    return result
}

export function groupUnderWin(
    statuses: Array<{ groupId: string; status: GroupPaceStatus; remaining: number }>,
    names: Map<string, string>,
    fraction: number,
): Win | null {
    if (fraction < GROUP_UNDER_MIN_ELAPSED) return null
    const best = statuses.filter((s) => s.status === 'UNDER' && s.remaining > 0).sort((a, b) => b.remaining - a.remaining)[0]
    if (!best) return null
    const name = names.get(best.groupId) ?? 'Grupo'
    return win('GROUP_UNDER', best.groupId, `${name} abaixo do previsto`, `${moneyWhole(best.remaining)} ainda disponíveis no grupo`, best.remaining)
}

export function planConfirmedWin(status: string, key: string): Win | null {
    if (status !== 'CONFIRMED' && status !== 'CLOSED') return null
    return win('PLAN_CONFIRMED', key, 'Mês organizado', 'Plano confirmado: cada real com destino', null)
}

// Desejos comprados que couberam na margem livre do plano, na ordem de
// prioridade (mesma alocação do backend: comprados consomem a margem primeiro).
export function boughtWithinPlan(
    wishes: Array<{ id: string; status: string; priority: number; estimatedAmount: number; actualAmount: number | null }>,
    freeMargin: number,
): string[] {
    const ids: string[] = []
    let used = 0
    for (const w of [...wishes].sort((a, b) => a.priority - b.priority)) {
        if (w.status !== 'BOUGHT') continue
        used += w.actualAmount ?? w.estimatedAmount
        if (round2(used) <= round2(freeMargin)) ids.push(w.id)
    }
    return ids
}

export function wishBoughtInPlanWin(boughtIds: string[], names: Map<string, string>, key: string): Win | null {
    if (boughtIds.length === 0) return null
    const title = boughtIds.length === 1 ? `${names.get(boughtIds[0]) ?? 'Desejo'} comprado sem sair do plano` : `${boughtIds.length} desejos comprados sem sair do plano`
    return win('WISH_BOUGHT_IN_PLAN', key, title, 'Coube na sobra que você planejou', boughtIds.length)
}

// Sem histórico de "fits": desejo em aberto que cabe e foi anotado há ≥ 3
// dias (ficou esperando e agora cabe). O de maior prioridade.
export function wishNowFitsWin(
    wishes: Array<{ id: string; name: string; status: string; fits: boolean; priority: number; createdAt: Date }>,
    today: Date,
): Win | null {
    // Criado até o fim do dia (hoje − 3).
    const limit = addDays(today, -WISH_FITS_MIN_AGE_DAYS + 1).getTime()
    const candidate = [...wishes]
        .sort((a, b) => a.priority - b.priority)
        .find((w) => w.status === 'OPEN' && w.fits && new Date(w.createdAt).getTime() < limit)
    if (!candidate) return null
    return win('WISH_NOW_FITS', candidate.id, `${candidate.name} já cabe no seu mês`, 'Está dentro do que sobra no plano', null)
}

// Quanto da economia vs média já cobre de cada desejo em aberto que ainda não
// cabe. A categoria de origem só é citada quando a economia vem toda dela.
export function wishProgress(
    savings: CategorySaving[],
    wishes: Array<{ id: string; name: string; status: string; fits: boolean; priority: number; estimatedAmount: number }>,
): Array<{ wishId: string; name: string; pct: number; sourceCategoryName: string | null }> {
    const total = savings.reduce((sum, s) => sum + s.saved, 0)
    if (total <= 0) return []
    const source = savings.length === 1 ? savings[0].name : null
    return [...wishes]
        .filter((w) => w.status === 'OPEN' && !w.fits && w.estimatedAmount > 0)
        .sort((a, b) => a.priority - b.priority)
        .map((w) => ({ wishId: w.id, name: w.name, pct: Math.min(100, Math.floor((total / w.estimatedAmount) * 100)), sourceCategoryName: source }))
        .filter((w) => w.pct >= 1)
}
