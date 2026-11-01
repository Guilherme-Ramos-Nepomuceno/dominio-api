// "Mês" financeiro: do dia `monthStartDay` de (year, month) até a véspera do
// mesmo dia no mês seguinte — ex: início 5 → mês 11/2026 = 05/11 a 04/12.
// Em mês mais curto que o dia escolhido (ex: 31 em fevereiro), vale o último
// dia do mês. Com início 1 é exatamente o mês calendário, com as MESMAS
// datas-limite que os agregados mensais sempre usaram (meia-noite local do
// dia 1 até 23:59:59.999 do último dia) — então quem não mexe na
// configuração não vê nenhum número mudar.
//
// Datas no horário local do servidor, como o resto da API (lançamentos são
// gravados ao meio-dia, então o fuso do servidor não muda em qual dia eles
// caem). Só o "hoje" é calculado explicitamente no fuso do Brasil (ver
// todayInSaoPaulo), porque é ele que muda conforme o relógio do servidor.

export interface PlanPeriod {
    start: Date
    // Inclusivo (23:59:59.999 do último dia).
    end: Date
}

export const TIME_ZONE = 'America/Sao_Paulo'
const DAY_MS = 24 * 60 * 60 * 1000

function lastDayOfMonth(year: number, month: number): number {
    return new Date(year, month, 0).getDate()
}

export function normalizeMonthStartDay(value: number | null | undefined): number {
    const day = Math.trunc(Number(value ?? 1))
    if (!Number.isFinite(day) || day < 1) return 1
    return Math.min(day, 31)
}

export function nextMonth(year: number, month: number): { year: number; month: number } {
    return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }
}

export function previousMonth(year: number, month: number): { year: number; month: number } {
    return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }
}

export function getPlanPeriod(year: number, month: number, monthStartDay: number = 1): PlanPeriod {
    const startDay = normalizeMonthStartDay(monthStartDay)
    const next = nextMonth(year, month)
    const firstDay = Math.min(startDay, lastDayOfMonth(year, month))
    const nextFirstDay = Math.min(startDay, lastDayOfMonth(next.year, next.month))

    return {
        start: new Date(year, month - 1, firstDay),
        // Dia 0 = último dia do mês anterior (cobre o início no dia 1).
        end: new Date(next.year, next.month - 1, nextFirstDay - 1, 23, 59, 59, 999),
    }
}

// Em qual "mês" financeiro uma data cai (o mês é o do INÍCIO do período).
export function getPeriodKeyForDate(date: Date, monthStartDay: number = 1): { year: number; month: number } {
    const year = date.getFullYear()
    const month = date.getMonth() + 1
    const { start } = getPlanPeriod(year, month, monthStartDay)
    if (date.getTime() >= start.getTime()) return { year, month }
    return previousMonth(year, month)
}

// Data de hoje no Brasil, como meia-noite local (mesma convenção das datas
// de período acima).
export function todayInSaoPaulo(now: Date = new Date()): Date {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
    return new Date(get('year'), get('month') - 1, get('day'))
}

export function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function endOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
}

export function addDays(date: Date, days: number): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

// Quantidade de dias de calendário de `from` até `to`, contando os dois
// (pelos componentes de data — horário de verão não desloca a conta).
export function daysInclusive(from: Date, to: Date): number {
    const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
    const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
    return Math.round((b - a) / DAY_MS) + 1
}

export function toISODate(date: Date): string {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}

// 'YYYY-MM-DD' → meia-noite local. null se o formato for inválido.
export function parseISODate(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    if (!match) return null
    const y = Number(match[1])
    const m = Number(match[2])
    const d = Number(match[3])
    const date = new Date(y, m - 1, d)
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
    return date
}

export const round2 = (value: number) => Math.round(value * 100) / 100
