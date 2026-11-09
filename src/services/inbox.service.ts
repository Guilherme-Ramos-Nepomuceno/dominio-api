import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { ITransactionRepository, UncategorizedTransaction } from '../types/protocols/transaction-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategorizationUseCase, RuleSuggestion } from '../types/usecases/categorization.usecase'
import { IInboxUseCase, InboxGroupDTO, InboxResponseDTO } from '../types/usecases/inbox.usecase'
import { identifyingNames, normalizedFullText, resolveGenericTerms } from '../utils/generic-terms'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'

// Quantos lançamentos sem categoria entram nos grupos de uma vez — o total
// continua exato (contagem à parte); só a lista detalhada é limitada, pra uma
// conta com milhares de pendências antigas não montar uma resposta gigante.
const INBOX_SCAN_LIMIT = 2000

const round2 = (value: number) => Math.round(value * 100) / 100

// Agrupa os lançamentos sem categoria, sempre separando receita de despesa
// (um estorno do mesmo comerciante não pode levar a categoria das compras).
//
// O que junta é o NOME: a descrição sem os termos genéricos da conta (pix,
// ted, recebido, banco...), olhando a descrição que a pessoa vê e a original
// do banco. "PIX RECEBIDO JP ALMEIDA" e "Transferência recebida pelo Pix - JP
// ALMEIDA - NU PAGAMENTOS" caem juntos em "jp almeida".
// Quando só sobram termos genéricos ("PIX - RECEBIDO 10/05"), junta só com
// texto idêntico (ignorando data/horário) — nunca com quem tem nome.
// Sem nada reconhecível, fica sozinho. A ordem de `rows` é mantida.
export interface InboxGroupList<T> {
    key: string
    rows: T[]
}

export function groupUncategorized<T extends Pick<UncategorizedTransaction, 'id' | 'type' | 'description' | 'originalDescription'>>(
    rows: T[],
    terms: string[],
): InboxGroupList<T>[] {
    const parent = rows.map((_, i) => i)
    const find = (i: number): number => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]]
            i = parent[i]
        }
        return i
    }
    const firstByKey = new Map<string, number>()
    const primaryKey: string[] = []
    const link = (key: string, index: number) => {
        const first = firstByKey.get(key)
        if (first === undefined) {
            firstByKey.set(key, index)
            return
        }
        const a = find(first)
        const b = find(index)
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b)
    }

    rows.forEach((row, index) => {
        const names = identifyingNames(row.description, row.originalDescription, terms)
        if (names.length > 0) {
            names.forEach((name) => link(`${row.type}:n:${name}`, index))
            primaryKey[index] = `${row.type}:n:${names[0]}`
            return
        }
        const text = normalizedFullText(row.description) ?? normalizedFullText(row.originalDescription)
        primaryKey[index] = text ? `${row.type}:x:${text}` : `tx:${row.id}`
        if (text) link(primaryKey[index], index)
    })

    const groups = new Map<number, InboxGroupList<T>>()
    rows.forEach((row, index) => {
        const root = find(index)
        const group = groups.get(root) ?? { key: primaryKey[root], rows: [] }
        group.rows.push(row)
        groups.set(root, group)
    })
    return Array.from(groups.values())
}

// Caixa de entrada: lançamentos registrados sem categoria (registro sem
// atrito), agrupados por comerciante pra categorizar vários de uma vez.
@injectable()
export class InboxService implements IInboxUseCase {
    constructor(
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
        @inject(TOKENS.CategorizationService)
        private categorizationService: ICategorizationUseCase,
        @inject(TOKENS.SettingRepository)
        private settingRepository: ISettingRepository,
    ) { }

    async getInbox(userId: string): Promise<InboxResponseDTO> {
        const [rows, total, setting] = await Promise.all([
            this.transactionRepository.findUncategorized(userId, INBOX_SCAN_LIMIT),
            this.transactionRepository.countUncategorized(userId),
            this.settingRepository.findByUserId(userId),
        ])
        if (rows.length === 0) return { total, groups: [] }

        const groupLists = groupUncategorized(rows, resolveGenericTerms(setting?.genericTerms))
        // `rows` já vem por data desc, então o primeiro de cada grupo é o mais recente.
        const suggestions = await this.categorizationService.suggestMany(
            userId,
            groupLists.map(({ rows: list }) => ({ description: list[0].originalDescription || list[0].description, type: list[0].type })),
        )

        const groups: InboxGroupDTO[] = groupLists.map(({ key, rows: list }, index) => ({
            key,
            merchantKey: list[0].merchantKey,
            label: list[0].description,
            count: list.length,
            totalAmount: round2(list.reduce((sum, t) => sum + t.amount, 0)),
            suggestion: suggestions[index]?.suggestion ?? null,
            transactions: list.map((t) => ({
                id: t.id,
                description: t.description,
                amount: t.amount,
                date: t.date.toISOString(),
                type: t.type,
                cardId: t.cardId,
                paymentMethod: t.paymentMethod,
            })),
        }))

        // Grupo maior primeiro (mais lançamentos resolvidos por clique); empate
        // vai pro de maior valor.
        groups.sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount)

        return { total, groups }
    }

    async countInbox(userId: string): Promise<number> {
        return this.transactionRepository.countUncategorized(userId)
    }

    async categorize(userId: string, transactionIds: string[], categoryId: string): Promise<{ updated: number; ruleSuggestion: RuleSuggestion | null }> {
        const ids = Array.from(new Set(transactionIds))

        const category = await this.categoryRepository.findById(categoryId)
        if (!category || category.userId !== userId) throw new AppError('Categoria não encontrada', 404)

        // Tudo ou nada: se qualquer id não for da conta ativa, não mexe em
        // nenhum (não revela qual — mesma resposta de "não encontrada").
        const found = await this.transactionRepository.findOwnershipByIds(ids)
        if (found.length !== ids.length || found.some((t) => t.userId !== userId)) {
            throw new AppError('Transação não encontrada', 404)
        }

        // Categoria de despesa numa receita (ou vice-versa) bagunçaria os
        // totais, que usam o tipo da categoria.
        if (found.some((t) => t.type !== category.type)) {
            throw new AppError('A categoria escolhida não é do mesmo tipo (receita/despesa) de todos os lançamentos', 400)
        }

        const result = await this.transactionRepository.setCategoryForUser(userId, ids, categoryId, 'MANUAL')

        // Aprendizado: o primeiro comerciante do lote que já tem 2
        // classificações manuais seguidas nessa categoria (e nenhuma regra)
        // vira pergunta "sempre colocar X em Y?".
        let ruleSuggestion: RuleSuggestion | null = null
        const seen = new Set<string>()
        for (const t of found) {
            if (!t.merchantKey || seen.has(t.merchantKey)) continue
            seen.add(t.merchantKey)
            ruleSuggestion = await this.categorizationService.ruleSuggestionFor(userId, t.merchantKey, categoryId, t.description)
            if (ruleSuggestion) break
        }

        return { updated: result.count, ruleSuggestion }
    }
}
