import { createHash } from 'crypto'
import { ParsedOfxTransaction } from './ofx-parser'

// Regras compartilhadas entre CSV e XLSX pra reconhecer colunas de
// data/descricao/valor/tipo pelo nome do cabecalho, e converter valores
// (que podem chegar como texto, numero ou Date, dependendo do formato).

export const DATE_HEADERS = ['data', 'date', 'dt']
export const DESCRIPTION_HEADERS = ['descricao', 'descrição', 'historico', 'histórico', 'title', 'memo', 'lancamento', 'lançamento', 'description']
export const AMOUNT_HEADERS = ['valor', 'amount', 'value']
export const TYPE_HEADERS = ['tipo', 'type']

export function normalizeHeader(h: string): string {
    return String(h)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
}

// "1.234,56" (BR) ou "1234.56" (internacional) -> 1234.56
export function parseBrNumber(raw: string): number {
    const cleaned = raw.trim().replace(/^R\$\s*/i, '')
    const hasComma = cleaned.includes(',')
    const hasDot = cleaned.includes('.')

    let normalized = cleaned
    if (hasComma && hasDot) {
        normalized = cleaned.replace(/\./g, '').replace(',', '.')
    } else if (hasComma) {
        normalized = cleaned.replace(',', '.')
    }
    return Number(normalized)
}

export function parseFlexibleDate(raw: string): Date | null {
    const value = raw.trim()

    const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12, 0, 0)

    const br = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
    if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]), 12, 0, 0)

    return null
}

export interface ColumnIndexes {
    dateIdx: number
    descIdx: number
    amountIdx: number
    typeIdx: number
}

export function findColumnIndexes(headers: string[]): ColumnIndexes {
    const normalized = headers.map(normalizeHeader)
    return {
        dateIdx: normalized.findIndex((h) => DATE_HEADERS.includes(h)),
        descIdx: normalized.findIndex((h) => DESCRIPTION_HEADERS.includes(h)),
        amountIdx: normalized.findIndex((h) => AMOUNT_HEADERS.includes(h)),
        typeIdx: normalized.findIndex((h) => TYPE_HEADERS.includes(h)),
    }
}

export function assertColumnsFound(indexes: ColumnIndexes, formatLabel: string): void {
    if (indexes.dateIdx === -1 || indexes.descIdx === -1 || indexes.amountIdx === -1) {
        throw new Error(`Não foi possível reconhecer as colunas do ${formatLabel} (esperado: data, descrição e valor)`)
    }
}

// Uma celula pode chegar como texto (CSV), numero ou Date (XLSX) - normaliza
// os tres formatos pro mesmo par {date, amount}.
export function coerceDate(value: unknown): Date | null {
    if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12, 0, 0)
    if (typeof value === 'string') return parseFlexibleDate(value)
    return null
}

export function coerceAmount(value: unknown): number {
    if (typeof value === 'number') return value
    if (typeof value === 'string') return parseBrNumber(value)
    return NaN
}

export function resolveType(typeRaw: unknown, amount: number): 'INCOME' | 'EXPENSE' {
    if (typeRaw !== undefined && typeRaw !== null && typeRaw !== '') {
        const normalized = normalizeHeader(String(typeRaw))
        return /^(c|credito|entrada|income)/.test(normalized) ? 'INCOME' : 'EXPENSE'
    }
    return amount < 0 ? 'EXPENSE' : 'INCOME'
}

export function buildExternalId(sourcePrefix: string, rowIndex: number, dateRaw: unknown, amountRaw: unknown, description: string): string {
    const key = `${String(dateRaw)}|${String(amountRaw)}|${description}|${rowIndex}`
    return `${sourcePrefix}:` + createHash('sha1').update(key).digest('hex').slice(0, 16)
}

export function rowToTransaction(
    fields: unknown[],
    indexes: ColumnIndexes,
    rowIndex: number,
    sourcePrefix: string,
): ParsedOfxTransaction | null {
    const dateRaw = fields[indexes.dateIdx]
    const descRaw = fields[indexes.descIdx]
    const amountRaw = fields[indexes.amountIdx]
    if (dateRaw === undefined || dateRaw === '' || amountRaw === undefined || amountRaw === '') return null

    const date = coerceDate(dateRaw)
    const amount = coerceAmount(amountRaw)
    if (!date || Number.isNaN(amount) || amount === 0) return null

    const type = resolveType(indexes.typeIdx !== -1 ? fields[indexes.typeIdx] : undefined, amount)
    const rawDescription = (descRaw !== undefined && descRaw !== null && String(descRaw).trim()) || 'Transação importada'
    const externalId = buildExternalId(sourcePrefix, rowIndex, dateRaw, amountRaw, rawDescription)

    return { externalId, date, amount: Math.abs(amount), type, rawDescription }
}
