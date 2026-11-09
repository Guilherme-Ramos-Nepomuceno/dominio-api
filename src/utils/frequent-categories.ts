import { TIME_ZONE } from './plan-period'

// Categorias "mais usadas agora" para os chips do registro rápido (PRD,
// feature 5): as mais registradas, com peso extra para as que a pessoa costuma
// registrar perto deste horário e no mesmo tipo de dia (útil ou fim de semana).
//
// Só o registro feito à mão diz "quando a pessoa gasta": o createdAt de um
// lançamento importado ou da Pluggy é a hora da sincronização, e o de uma
// parcela/recorrência é a hora em que a série foi criada. Esses entram só na
// contagem simples.

export interface FrequentRow {
    categoryId: string
    createdAt: Date
    // Registrado à mão (sem externalId e fora de uma série).
    manual?: boolean
}

// Distância (em horas) que ainda conta como "perto deste horário".
export const MOMENT_HOUR_WINDOW = 2
const MOMENT_HOUR_WEIGHT = 3
const SAME_DAY_TYPE_WEIGHT = 2

const formatter = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23', weekday: 'short' })

export function momentInSaoPaulo(date: Date): { hour: number; weekend: boolean } {
    const parts = formatter.formatToParts(date)
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? ''
    return { hour, weekend: weekday === 'Sat' || weekday === 'Sun' }
}

function hourDistance(a: number, b: number): number {
    const diff = Math.abs(a - b) % 24
    return Math.min(diff, 24 - diff)
}

// Ordena categorias por pontuação: 1 por registro, +3 se foi registrado à mão
// perto deste horário, +2 se além disso foi no mesmo tipo de dia. Empate: a
// usada mais recentemente primeiro.
export function rankFrequentCategories(rows: FrequentRow[], now: Date): string[] {
    const current = momentInSaoPaulo(now)
    const scores = new Map<string, { score: number; last: number }>()
    for (const row of rows) {
        let score = 1
        if (row.manual) {
            const moment = momentInSaoPaulo(row.createdAt)
            if (hourDistance(moment.hour, current.hour) <= MOMENT_HOUR_WINDOW) {
                score += MOMENT_HOUR_WEIGHT
                if (moment.weekend === current.weekend) score += SAME_DAY_TYPE_WEIGHT
            }
        }
        const entry = scores.get(row.categoryId) ?? { score: 0, last: 0 }
        entry.score += score
        entry.last = Math.max(entry.last, row.createdAt.getTime())
        scores.set(row.categoryId, entry)
    }
    return Array.from(scores.entries())
        .sort((a, b) => b[1].score - a[1].score || b[1].last - a[1].last)
        .map(([id]) => id)
}
