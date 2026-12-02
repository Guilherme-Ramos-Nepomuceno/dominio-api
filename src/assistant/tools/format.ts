import { z } from 'zod'
import { nextMonth, previousMonth } from '../../utils/plan-period'
import { ToolContext } from '../types'

// Helpers das tools: entrada de período, números e rótulos em português.

export const periodInput = {
    ano: z.number().int().min(2000).max(2100).optional().describe('Ano (ex: 2026). Sem ele, o mês financeiro atual.'),
    mes: z.number().int().min(1).max(12).optional().describe('Mês de 1 a 12. Sem ele, o mês financeiro atual.'),
}

export function resolvePeriod(ctx: ToolContext, input: { ano?: number; mes?: number }): { year: number; month: number } {
    if (input.ano && input.mes) return { year: input.ano, month: input.mes }
    if (input.mes) return { year: ctx.currentPeriod.year, month: input.mes }
    return ctx.currentPeriod
}

// Os N meses que terminam em (year, month), do mais antigo ao mais novo.
export function monthsEndingAt(year: number, month: number, count: number): Array<{ year: number; month: number }> {
    const months: Array<{ year: number; month: number }> = []
    let cursor = { year, month }
    for (let i = 0; i < count; i++) {
        months.unshift(cursor)
        cursor = previousMonth(cursor.year, cursor.month)
    }
    return months
}

export function monthKey(period: { year: number; month: number }): string {
    return `${period.year}-${String(period.month).padStart(2, '0')}`
}

export function isFuturePeriod(ctx: ToolContext, period: { year: number; month: number }): boolean {
    const next = nextMonth(ctx.currentPeriod.year, ctx.currentPeriod.month)
    return period.year > next.year || (period.year === next.year && period.month > next.month)
}

export function money(value: unknown): number {
    const n = Number(value ?? 0)
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
}

export function isoDate(value: Date | string | null | undefined): string | null {
    if (!value) return null
    if (typeof value === 'string') return value.slice(0, 10)
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
}

export const TYPE_LABEL = { INCOME: 'receita', EXPENSE: 'despesa' } as const
export const STATUS_LABEL = { PAID: 'pago', PENDING: 'pendente', CANCELLED: 'cancelado' } as const

export function typeFromLabel(label: 'receita' | 'despesa'): 'INCOME' | 'EXPENSE' {
    return label === 'receita' ? 'INCOME' : 'EXPENSE'
}

// Busca por texto sem acento e sem caixa ("Padaria" acha "PADARIA SÃO JOÃO").
export function normalizeText(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .trim()
}
