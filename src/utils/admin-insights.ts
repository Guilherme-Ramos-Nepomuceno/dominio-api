// Leitura de uso para o painel de admin: estado de cada pessoa, funil de
// ativação e onde param no guiado. Lógica pura (as consultas ficam no
// repositório) — testável sem banco. Nunca lida com valores nem descrições
// de lançamentos.

const DAY_MS = 24 * 60 * 60 * 1000

export type ActivityStatus = 'ACTIVE' | 'COOLING' | 'STOPPED' | 'NEVER'

// Ativa: mexeu no app nos últimos 7 dias. Esfriando: 8 a 21 dias. Parou: mais
// de 21. Nunca: cadastrou e não há nenhum evento.
export function activityStatus(lastSeen: Date | null, now: Date): ActivityStatus {
    if (!lastSeen) return 'NEVER'
    const days = (now.getTime() - lastSeen.getTime()) / DAY_MS
    if (days <= 7) return 'ACTIVE'
    if (days <= 21) return 'COOLING'
    return 'STOPPED'
}

export interface PersonFacts {
    openedApp: boolean
    hasTransaction: boolean
    planConfirmed: boolean
    // Semanas diferentes (segunda a domingo) com alguma atividade.
    weeksActive: number
}

// Etapas da ativação, na ordem do PRD. Cada pessoa "chega" até a última que
// cumpriu na sequência (pular uma etapa conta como parar nela).
export const FUNNEL_STEPS = [
    { key: 'SIGNED_UP', label: 'Criou a conta' },
    { key: 'OPENED', label: 'Abriu o app' },
    { key: 'FIRST_TRANSACTION', label: 'Registrou o 1º gasto' },
    { key: 'PLAN_CONFIRMED', label: 'Confirmou o plano' },
    { key: 'RETURNED', label: 'Voltou em outra semana' },
    { key: 'HABIT', label: '4 semanas ativas' },
] as const

export type FunnelStepKey = (typeof FUNNEL_STEPS)[number]['key']

export function funnelStage(p: PersonFacts): number {
    const reached = [
        true,
        p.openedApp,
        p.hasTransaction,
        p.planConfirmed,
        p.weeksActive >= 2,
        p.weeksActive >= 4,
    ]
    let stage = 0
    while (stage + 1 < reached.length && reached[stage + 1]) stage++
    return stage
}

export interface FunnelStepDTO {
    key: FunnelStepKey
    label: string
    // Pessoas que chegaram até aqui (ou além).
    count: number
    // Paradas exatamente nesta etapa.
    stoppedHere: number
}

export function buildFunnel(people: PersonFacts[]): FunnelStepDTO[] {
    const stages = people.map(funnelStage)
    return FUNNEL_STEPS.map((step, index) => ({
        key: step.key,
        label: step.label,
        count: stages.filter((s) => s >= index).length,
        stoppedHere: stages.filter((s) => s === index).length,
    }))
}

// --- Guiado ---

export interface GuideEventRow {
    userId: string
    name: string // guide_step_shown | guide_finished | guide_skipped
    tour: string | null
    step: string | null
    createdAt: Date
}

export interface GuideTourInsight {
    tour: string
    started: number
    finished: number
    skipped: number
    // Quem viu passos mas não terminou nem pulou: em qual passo ficou.
    inProgress: number
    stoppedAt: Array<{ step: string; count: number }>
    // Onde pularam o guia.
    skippedAt: Array<{ step: string; count: number }>
}

export function guideInsights(rows: GuideEventRow[]): GuideTourInsight[] {
    const byTour = new Map<string, Map<string, { lastStep: string | null; lastAt: number; finished: boolean; skipped: boolean; skippedStep: string | null }>>()
    for (const row of rows) {
        if (!row.tour) continue
        const users = byTour.get(row.tour) ?? new Map()
        const state = users.get(row.userId) ?? { lastStep: null, lastAt: 0, finished: false, skipped: false, skippedStep: null }
        const at = row.createdAt.getTime()
        if (row.name === 'guide_step_shown' && row.step && at >= state.lastAt) {
            state.lastStep = row.step
            state.lastAt = at
        }
        if (row.name === 'guide_finished') state.finished = true
        if (row.name === 'guide_skipped') {
            state.skipped = true
            state.skippedStep = row.step ?? state.skippedStep
        }
        users.set(row.userId, state)
        byTour.set(row.tour, users)
    }

    const rank = (steps: Array<string | null>) => {
        const counts = new Map<string, number>()
        for (const s of steps) if (s) counts.set(s, (counts.get(s) ?? 0) + 1)
        return Array.from(counts.entries())
            .map(([step, count]) => ({ step, count }))
            .sort((a, b) => b.count - a.count || a.step.localeCompare(b.step))
    }

    return Array.from(byTour.entries())
        .map(([tour, users]) => {
            const states = Array.from(users.values())
            const open = states.filter((s) => !s.finished && !s.skipped)
            const skipped = states.filter((s) => s.skipped && !s.finished)
            return {
                tour,
                started: states.length,
                finished: states.filter((s) => s.finished).length,
                skipped: skipped.length,
                inProgress: open.length,
                stoppedAt: rank(open.map((s) => s.lastStep)),
                skippedAt: rank(skipped.map((s) => s.skippedStep ?? s.lastStep)),
            }
        })
        .sort((a, b) => b.started - a.started)
}

// "guilherme@gmail.com" → "gu•••@gmail.com": dá para reconhecer sem expor.
export function maskEmail(email: string): string {
    const [local, domain] = email.split('@')
    if (!domain) return '•••'
    return `${local.slice(0, Math.min(2, local.length))}•••@${domain}`
}

export function firstName(name: string | null, email: string): string {
    const first = name?.trim().split(/\s+/)[0]
    return first || email.split('@')[0]
}
