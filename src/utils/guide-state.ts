// Progresso do guiado (dicas nas telas reais), por pessoa: para cada roteiro,
// os passos que ela já marcou como "Entendi" e se terminou ou pulou. Os passos
// concluídos por ação (definiu o orçamento, confirmou o plano) o front deduz
// dos próprios dados — aqui fica só o que não dá para deduzir.

export interface GuideTourState {
    acked: string[]
    done: boolean
    skipped: boolean
    updatedAt: string
}

export type GuideState = Record<string, GuideTourState>

export interface GuidePatch {
    tour: string
    ack?: string[]
    done?: boolean
    skipped?: boolean
    // Recomeça o roteiro ("Rever dicas").
    reset?: boolean
}

const MAX_ACKED = 50

function normalizeTour(raw: any): GuideTourState | null {
    if (!raw || typeof raw !== 'object') return null
    return {
        acked: Array.isArray(raw.acked) ? raw.acked.filter((s: unknown) => typeof s === 'string').slice(0, MAX_ACKED) : [],
        done: raw.done === true,
        skipped: raw.skipped === true,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
    }
}

export function normalizeGuideState(raw: unknown): GuideState {
    const result: GuideState = {}
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result
    for (const [tour, value] of Object.entries(raw as Record<string, unknown>)) {
        const normalized = normalizeTour(value)
        if (normalized) result[tour] = normalized
    }
    return result
}

export function applyGuidePatch(state: GuideState, patch: GuidePatch, now: Date = new Date()): GuideState {
    const current = patch.reset ? undefined : state[patch.tour]
    const acked = new Set(current?.acked ?? [])
    for (const step of patch.ack ?? []) acked.add(step)
    return {
        ...state,
        [patch.tour]: {
            acked: Array.from(acked).slice(0, MAX_ACKED),
            done: patch.done ?? current?.done ?? false,
            skipped: patch.skipped ?? current?.skipped ?? false,
            updatedAt: now.toISOString(),
        },
    }
}
