import { createHash } from 'crypto'
import { parseBrNumber } from '../tabular-statement-parser'

export { parseBrNumber }

export function buildPdfExternalId(sourcePrefix: string, ...parts: (string | number)[]): string {
    const key = parts.join('|')
    return `${sourcePrefix}:` + createHash('sha1').update(key).digest('hex').slice(0, 16)
}

export const MONTH_ABBR: Record<string, number> = {
    jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
    jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
}

export function normalizeMonthAbbr(raw: string): number | null {
    const key = raw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .slice(0, 3)
    return MONTH_ABBR[key] ?? null
}
