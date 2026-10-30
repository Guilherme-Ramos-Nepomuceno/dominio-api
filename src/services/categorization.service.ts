import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import {
    ICategorizationUseCase,
    CategorySuggestion,
    SuggestionInput,
    SuggestionResult,
} from '../types/usecases/categorization.usecase'
import { normalizeMerchantKey } from '../utils/merchant-key'
import { extractMerchantPrefix } from '../utils/merchant-prefix'

// Janela do histórico por comerciante — hábito de 2 anos atrás (ex: academia
// que a pessoa trocou) não deve pesar igual ao de agora.
const MERCHANT_WINDOW_DAYS = 183
// Confiança alta por comerciante: maioria clara E mais de uma ocorrência.
const MERCHANT_HIGH_SHARE = 0.8
const MERCHANT_HIGH_MIN_COUNT = 2

const FREQUENT_WINDOW_DAYS = 90
const FREQUENT_LIMIT = 3
// Teto de linhas lidas pra calcular as "mais usadas" — 90 dias de uma conta
// normal ficam bem abaixo disso; só protege contra conta com volume absurdo.
const FREQUENT_SCAN_LIMIT = 2000

// Dia da semana/hora no fuso do Brasil — o servidor roda em UTC, e "almoço de
// terça" tem que ser terça ao meio-dia pra pessoa, não pro servidor.
const TIME_ZONE = 'America/Sao_Paulo'
const weekdayHourFormatter = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, weekday: 'short', hour: 'numeric', hourCycle: 'h23' })

function localWeekdayAndBand(date: Date): string {
    const parts = weekdayHourFormatter.formatToParts(date)
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? ''
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
    // Madrugada / manhã / tarde / noite.
    const band = hour < 6 ? 0 : hour < 12 ? 1 : hour < 18 ? 2 : 3
    return `${weekday}:${band}`
}

function topByCount(ids: string[]): string[] {
    const counts = new Map<string, number>()
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id)
}

// Única fonte de sugestão de categoria (import de extrato, fila da Pluggy,
// lançamento rápido). Ordem:
//   (a) HISTORY  — a mesma descrição crua já foi classificada antes;
//   (b) MERCHANT — o mesmo comerciante (merchantKey) já foi classificado
//       (categoria mais frequente nos últimos 6 meses);
//   (c) MERCHANT/LOW — o mesmo prefixo de adquirente antes do "*" (fallback
//       antigo, mantido pra quem ainda não tem merchantKey preenchido).
@injectable()
export class CategorizationService implements ICategorizationUseCase {
    constructor(
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
    ) { }

    async suggestMany(userId: string, items: SuggestionInput[], now: Date = new Date()): Promise<SuggestionResult[]> {
        if (items.length === 0) return []

        const descriptions = Array.from(new Set(items.map((i) => i.description).filter(Boolean)))
        const merchantKeyByDescription = new Map<string, string>()
        const prefixByDescription = new Map<string, string>()
        for (const description of descriptions) {
            const key = normalizeMerchantKey(description)
            if (key) merchantKeyByDescription.set(description, key)
            const prefix = extractMerchantPrefix(description)
            if (prefix) prefixByDescription.set(description, prefix)
        }

        const since = new Date(now.getTime() - MERCHANT_WINDOW_DAYS * 24 * 60 * 60 * 1000)
        const [history, merchantCounts, prefixMatches, categories] = await Promise.all([
            this.transactionRepository.findMostRecentByOriginalDescriptions(userId, descriptions),
            this.transactionRepository.countCategoriesByMerchantKeys(userId, Array.from(new Set(merchantKeyByDescription.values())), since),
            this.transactionRepository.findMostRecentByDescriptionPrefixes(userId, Array.from(new Set(prefixByDescription.values()))),
            this.categoryRepository.findAll(userId),
        ])

        // Só sugere categoria que ainda existe na conta e que é do mesmo tipo
        // do lançamento (quando o tipo é conhecido).
        const categoryTypeById = new Map(categories.map((c) => [c.id, c.type]))
        const isUsable = (categoryId: string, type?: 'INCOME' | 'EXPENSE') => {
            const categoryType = categoryTypeById.get(categoryId)
            if (!categoryType) return false
            return !type || categoryType === type
        }

        const prefixMap = new Map(prefixMatches.map((p) => [p.prefix, p.categoryId]))

        return items.map((item): SuggestionResult => {
            const sameDescription = history.filter((h) => h.originalDescription === item.description)
            // O nome é reaproveitado no match exato, independente do tipo.
            const suggestedDescription = sameDescription[0]?.description ?? null

            // (a) HISTORY
            const exact = sameDescription.find((h) => (!item.type || h.type === item.type) && isUsable(h.categoryId, item.type))
            if (exact) {
                return { suggestion: { categoryId: exact.categoryId, source: 'HISTORY', confidence: 'HIGH' }, suggestedDescription }
            }

            // (b) MERCHANT
            const merchantKey = merchantKeyByDescription.get(item.description)
            if (merchantKey) {
                const totals = new Map<string, number>()
                let total = 0
                for (const row of merchantCounts) {
                    if (row.merchantKey !== merchantKey) continue
                    if (item.type && row.type !== item.type) continue
                    if (!isUsable(row.categoryId, item.type)) continue
                    totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + row.count)
                    total += row.count
                }
                const best = Array.from(totals.entries()).sort((a, b) => b[1] - a[1])[0]
                if (best) {
                    const [categoryId, count] = best
                    const confidence = count / total >= MERCHANT_HIGH_SHARE && total >= MERCHANT_HIGH_MIN_COUNT ? 'HIGH' : 'MEDIUM'
                    return { suggestion: { categoryId, source: 'MERCHANT', confidence }, suggestedDescription }
                }
            }

            // (c) prefixo do adquirente — sinal mais fraco
            const prefix = prefixByDescription.get(item.description)
            const prefixCategoryId = prefix ? prefixMap.get(prefix) : undefined
            if (prefixCategoryId && isUsable(prefixCategoryId, item.type)) {
                return { suggestion: { categoryId: prefixCategoryId, source: 'MERCHANT', confidence: 'LOW' }, suggestedDescription }
            }

            return { suggestion: null, suggestedDescription }
        })
    }

    async suggest(userId: string, description: string, type?: 'INCOME' | 'EXPENSE'): Promise<CategorySuggestion | null> {
        if (!description.trim()) return null
        const [result] = await this.suggestMany(userId, [{ description, type }])
        return result?.suggestion ?? null
    }

    async frequentCategories(userId: string, type: 'INCOME' | 'EXPENSE', now: Date = new Date()): Promise<string[]> {
        const since = new Date(now.getTime() - FREQUENT_WINDOW_DAYS * 24 * 60 * 60 * 1000)
        const [recent, categories] = await Promise.all([
            this.transactionRepository.findCategorizedSince(userId, type, since, FREQUENT_SCAN_LIMIT),
            this.categoryRepository.findAll(userId),
        ])
        const validIds = new Set(categories.filter((c) => c.type === type).map((c) => c.id))

        const result: string[] = []
        const push = (ids: string[]) => {
            for (const id of ids) {
                if (result.length >= FREQUENT_LIMIT) return
                if (validIds.has(id) && !result.includes(id)) result.push(id)
            }
        }

        // Mesmo dia da semana + mesma faixa de horário de agora primeiro
        // (ex: terça no almoço → "Restaurante"), depois o geral dos 90 dias.
        const context = localWeekdayAndBand(now)
        push(topByCount(recent.filter((r) => localWeekdayAndBand(r.createdAt) === context).map((r) => r.categoryId)))
        push(topByCount(recent.map((r) => r.categoryId)))

        // Sem uso recente suficiente: mais usadas em todo o histórico.
        if (result.length < FREQUENT_LIMIT) {
            const allTime = await this.transactionRepository.countByCategoryForType(userId, type)
            push(allTime.map((r) => r.categoryId))
        }

        return result
    }
}
