import { injectable, inject } from 'tsyringe'
import { Category, CategoryRule } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryRuleRepository, IPluggyCategoryMapRepository } from '../types/protocols/category-rule-repository.protocol'
import {
    ICategorizationUseCase,
    CategorySuggestion,
    SuggestionInput,
    SuggestionResult,
    AutoCategory,
    RuleSuggestion,
    RuleConflict,
    PluggyCategoryMapEntryDTO,
} from '../types/usecases/categorization.usecase'
import { normalizeMerchantKey } from '../utils/merchant-key'
import { extractMerchantPrefix } from '../utils/merchant-prefix'
import { selectRule, ruleCoversKey, RuleCandidate } from '../utils/category-rules'
import { normalizedFullText, resolveGenericTerms, stripGenericTerms } from '../utils/generic-terms'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { lookupMerchantCategory, CANONICAL_SYNONYMS, findCategoryByNames } from '../utils/merchant-dictionary'
import { defaultNamesForPluggyCategory, normalizePluggyCategory, DEFAULT_PLUGGY_CATEGORIES } from '../utils/pluggy-category-defaults'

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

// Quantas classificações manuais iguais seguidas viram sugestão de regra.
const RULE_SUGGESTION_STREAK = 2

function topByCount(ids: string[]): string[] {
    const counts = new Map<string, number>()
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id)
}

function toCandidate(rule: CategoryRule): RuleCandidate & { rule: CategoryRule } {
    return {
        id: rule.id,
        merchantKey: rule.merchantKey,
        categoryId: rule.categoryId,
        minAmount: rule.minAmount === null ? null : Number(rule.minAmount),
        maxAmount: rule.maxAmount === null ? null : Number(rule.maxAmount),
        createdAt: rule.createdAt,
        rule,
    }
}

// Única fonte de sugestão de categoria (import de extrato, fila da Pluggy,
// lançamento rápido, caixa de entrada). Ordem:
//   (1) RULE       — regra do comerciante (com faixa de valor, se houver) — HIGH;
//   (2) HISTORY    — a mesma descrição crua já foi classificada antes — HIGH;
//   (3) MERCHANT   — o mesmo comerciante (merchantKey) já foi classificado
//       (categoria mais frequente nos últimos 6 meses);
//   (4) MERCHANT/LOW — o mesmo prefixo de adquirente antes do "*";
//   (5) PLUGGY     — categoria da Pluggy mapeada (aprendida ou padrão) — MEDIUM;
//   (6) DICTIONARY — comerciante conhecido do dicionário — LOW.
// Só RULE e HISTORY (HIGH) são aplicadas sozinhas em lançamento novo.
@injectable()
export class CategorizationService implements ICategorizationUseCase {
    constructor(
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
        // Opcionais só pra não obrigar todo teste antigo a montar os mocks —
        // no container são sempre injetados.
        @inject(TOKENS.CategoryRuleRepository)
        private categoryRuleRepository?: ICategoryRuleRepository,
        @inject(TOKENS.PluggyCategoryMapRepository)
        private pluggyCategoryMapRepository?: IPluggyCategoryMapRepository,
        @inject(TOKENS.SettingRepository)
        private settingRepository?: ISettingRepository,
    ) { }

    private async genericTerms(userId: string): Promise<string[]> {
        const setting = await this.settingRepository?.findByUserId(userId)
        return resolveGenericTerms(setting?.genericTerms)
    }

    async suggestMany(userId: string, items: SuggestionInput[], now: Date = new Date()): Promise<SuggestionResult[]> {
        if (items.length === 0) return []

        const descriptions = Array.from(new Set(items.map((i) => i.description).filter(Boolean)))
        const merchantKeyByDescription = new Map<string, string>()
        const prefixByDescription = new Map<string, string>()
        const fullTextByDescription = new Map<string, string>()
        for (const description of descriptions) {
            const key = normalizeMerchantKey(description)
            if (key) merchantKeyByDescription.set(description, key)
            const fullText = normalizedFullText(description)
            if (fullText) fullTextByDescription.set(description, fullText)
            const prefix = extractMerchantPrefix(description)
            if (prefix) prefixByDescription.set(description, prefix)
        }
        const merchantKeys = Array.from(new Set(merchantKeyByDescription.values()))
        const hasPluggyCategories = items.some((i) => i.pluggyCategory)

        const since = new Date(now.getTime() - MERCHANT_WINDOW_DAYS * 24 * 60 * 60 * 1000)
        const [history, merchantCounts, prefixMatches, categories, rules, pluggyMaps] = await Promise.all([
            this.transactionRepository.findMostRecentByOriginalDescriptions(userId, descriptions),
            this.transactionRepository.countCategoriesByMerchantKeys(userId, merchantKeys, since),
            this.transactionRepository.findMostRecentByDescriptionPrefixes(userId, Array.from(new Set(prefixByDescription.values()))),
            this.categoryRepository.findAll(userId),
            // Todas as regras: o nome da regra pode aparecer no meio da descrição.
            this.categoryRuleRepository?.findByUserId(userId) ?? Promise.resolve([]),
            hasPluggyCategories && this.pluggyCategoryMapRepository ? this.pluggyCategoryMapRepository.findByUserId(userId) : Promise.resolve([]),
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
        const ruleCandidates = rules.map(toCandidate)
        const learnedPluggy = new Map(pluggyMaps.map((m) => [normalizePluggyCategory(m.pluggyCategory), m.categoryId]))

        return items.map((item): SuggestionResult => {
            const sameDescription = history.filter((h) => h.originalDescription === item.description)
            // O nome é reaproveitado no match exato, independente do tipo.
            const suggestedDescription = sameDescription[0]?.description ?? null
            const merchantKey = merchantKeyByDescription.get(item.description)

            // (1) RULE
            const rule = selectRule(ruleCandidates, merchantKey, item.amount, (r) => isUsable(r.categoryId, item.type), fullTextByDescription.get(item.description))
            if (rule) {
                return { suggestion: { categoryId: rule.categoryId, source: 'RULE', confidence: 'HIGH', ruleId: rule.id }, suggestedDescription }
            }

            // (2) HISTORY
            const exact = sameDescription.find((h) => (!item.type || h.type === item.type) && isUsable(h.categoryId, item.type))
            if (exact) {
                return { suggestion: { categoryId: exact.categoryId, source: 'HISTORY', confidence: 'HIGH' }, suggestedDescription }
            }

            // (3) MERCHANT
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

            // (4) prefixo do adquirente — sinal mais fraco
            const prefix = prefixByDescription.get(item.description)
            const prefixCategoryId = prefix ? prefixMap.get(prefix) : undefined
            if (prefixCategoryId && isUsable(prefixCategoryId, item.type)) {
                return { suggestion: { categoryId: prefixCategoryId, source: 'MERCHANT', confidence: 'LOW' }, suggestedDescription }
            }

            // (5) PLUGGY — mapa aprendido na fila, senão o padrão por nome
            if (item.pluggyCategory) {
                const learned = learnedPluggy.get(normalizePluggyCategory(item.pluggyCategory))
                const categoryId = learned && isUsable(learned, item.type)
                    ? learned
                    : findCategoryByNames(categories, defaultNamesForPluggyCategory(item.pluggyCategory), item.type ?? 'EXPENSE')?.id
                if (categoryId) return { suggestion: { categoryId, source: 'PLUGGY', confidence: 'MEDIUM' }, suggestedDescription }
            }

            // (6) DICTIONARY — só despesa (o dicionário é de onde se gasta)
            if (!item.type || item.type === 'EXPENSE') {
                const canonical = lookupMerchantCategory(merchantKey)
                const category = canonical ? findCategoryByNames(categories, CANONICAL_SYNONYMS[canonical], 'EXPENSE') : null
                if (category) return { suggestion: { categoryId: category.id, source: 'DICTIONARY', confidence: 'LOW' }, suggestedDescription }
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

        // As mais registradas nos últimos 90 dias.
        push(topByCount(recent.map((r) => r.categoryId)))

        // Sem uso recente suficiente: mais usadas em todo o histórico.
        if (result.length < FREQUENT_LIMIT) {
            const allTime = await this.transactionRepository.countByCategoryForType(userId, type)
            push(allTime.map((r) => r.categoryId))
        }

        return result
    }

    // --- Aplicação automática e aprendizado (Fase 4) ---

    async autoCategorize(userId: string, input: SuggestionInput): Promise<AutoCategory | null> {
        if (!input.description?.trim()) return null
        const [result] = await this.suggestMany(userId, [input])
        const suggestion = result?.suggestion
        if (!suggestion || suggestion.confidence !== 'HIGH') return null
        if (suggestion.source !== 'RULE' && suggestion.source !== 'HISTORY') return null

        if (suggestion.ruleId) await this.recordRuleHits([suggestion.ruleId])
        return { categoryId: suggestion.categoryId, categorizedBy: suggestion.source, ...(suggestion.ruleId && { ruleId: suggestion.ruleId }) }
    }

    async recordRuleHits(ruleIds: string[]): Promise<void> {
        if (ruleIds.length === 0 || !this.categoryRuleRepository) return
        await this.categoryRuleRepository.incrementHits(ruleIds)
    }

    async ruleSuggestionFor(userId: string, merchantKey: string | null, categoryId: string, label: string): Promise<RuleSuggestion | null> {
        if (!merchantKey || !this.categoryRuleRepository) return null
        // A regra proposta é só o nome, sem os termos genéricos ("pix recebido
        // jp almeida" -> "jp almeida"); só termo genérico não vira regra (uma
        // regra "pix recebido" pegaria todo PIX).
        const ruleKey = stripGenericTerms(merchantKey, await this.genericTerms(userId))
        if (!ruleKey) return null
        // Já tem regra que cobre esse comerciante (igual ou contida)?
        const existing = await this.categoryRuleRepository.findByUserId(userId)
        if (existing.some((r) => ruleCoversKey(r.merchantKey, merchantKey))) return null

        // Inclui a classificação que acabou de ser gravada (já é MANUAL no banco).
        const last = await this.transactionRepository.findLastManualByMerchantKey(userId, merchantKey, RULE_SUGGESTION_STREAK)
        if (last.length < RULE_SUGGESTION_STREAK || last.some((t) => t.categoryId !== categoryId)) return null

        return { merchantKey: ruleKey, categoryId, label }
    }

    async ruleConflictFor(
        userId: string,
        transaction: { merchantKey: string | null; amount: number; categoryId: string | null; type: 'INCOME' | 'EXPENSE' },
    ): Promise<RuleConflict | null> {
        if (!transaction.merchantKey || !transaction.categoryId || !this.categoryRuleRepository) return null
        const rules = await this.categoryRuleRepository.findByUserId(userId)
        // A regra que categorizou: a que valeria pra esse valor e aponta pra
        // categoria que o lançamento tinha.
        const rule = selectRule(rules.map(toCandidate), transaction.merchantKey, transaction.amount, (r) => r.categoryId === transaction.categoryId)
        if (!rule) return null
        return { ruleId: rule.id, merchantKey: rule.merchantKey, categoryId: rule.categoryId }
    }

    // --- Mapa de categorias da Pluggy ---

    async learnPluggyCategory(userId: string, pluggyCategory: string, categoryId: string): Promise<void> {
        if (!this.pluggyCategoryMapRepository || !pluggyCategory.trim()) return
        await this.pluggyCategoryMapRepository.upsert(userId, pluggyCategory.trim(), categoryId)
    }

    async listPluggyCategoryMap(userId: string): Promise<PluggyCategoryMapEntryDTO[]> {
        const [learned, categories] = await Promise.all([
            this.pluggyCategoryMapRepository?.findByUserId(userId) ?? Promise.resolve([]),
            this.categoryRepository.findAll(userId),
        ])
        const entries: PluggyCategoryMapEntryDTO[] = learned.map((m) => ({ pluggyCategory: m.pluggyCategory, categoryId: m.categoryId, source: 'LEARNED' }))
        const learnedKeys = new Set(learned.map((m) => normalizePluggyCategory(m.pluggyCategory)))

        for (const name of DEFAULT_PLUGGY_CATEGORIES) {
            if (learnedKeys.has(normalizePluggyCategory(name))) continue
            const category = findCategoryByNames(categories as Category[], defaultNamesForPluggyCategory(name), 'EXPENSE')
            entries.push({ pluggyCategory: name, categoryId: category?.id ?? null, source: 'DEFAULT' })
        }
        return entries.sort((a, b) => a.pluggyCategory.localeCompare(b.pluggyCategory))
    }

    // categoryId null = esquece o aprendido (volta pro padrão por nome).
    async setPluggyCategoryMap(userId: string, pluggyCategory: string, categoryId: string | null): Promise<PluggyCategoryMapEntryDTO[]> {
        if (!this.pluggyCategoryMapRepository) throw new AppError('Mapa de categorias indisponível', 500)
        const name = pluggyCategory.trim()
        if (!name) throw new AppError('Categoria da Pluggy inválida', 400)

        if (categoryId) {
            const category = await this.categoryRepository.findById(categoryId)
            if (!category || category.userId !== userId) throw new AppError('Categoria não encontrada', 404)
            // Mesmo registro se a Pluggy mandou com outra caixa/acentuação.
            const existing = (await this.pluggyCategoryMapRepository.findByUserId(userId)).find(
                (m) => normalizePluggyCategory(m.pluggyCategory) === normalizePluggyCategory(name),
            )
            await this.pluggyCategoryMapRepository.upsert(userId, existing?.pluggyCategory ?? name, categoryId)
        } else {
            const existing = (await this.pluggyCategoryMapRepository.findByUserId(userId)).filter(
                (m) => normalizePluggyCategory(m.pluggyCategory) === normalizePluggyCategory(name),
            )
            for (const m of existing) await this.pluggyCategoryMapRepository.delete(userId, m.pluggyCategory)
        }
        return this.listPluggyCategoryMap(userId)
    }
}
