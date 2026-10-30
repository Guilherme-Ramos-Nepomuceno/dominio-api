import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { ITransactionUseCase } from '../types/usecases/transaction.usecase'
import { ITransactionImportUseCase, ImportPreviewRowDTO, ConfirmImportRowDTO, ConfirmImportResult } from '../types/usecases/transaction-import.usecase'
import { parseStatementFile } from '../utils/statement-parser'
import { extractInstallmentInfo } from '../utils/installment-parser'
import { extractMerchantPrefix } from '../utils/merchant-prefix'
import { findBestPendingMatch, PendingCandidate } from '../utils/description-match'

@injectable()
export class TransactionImportService implements ITransactionImportUseCase {
    constructor(
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase,
    ) { }

    // Confere que o cartão é do usuário e que, se for combinado (crédito+débito),
    // o lado da importação foi informado — sem isso não dá pra saber se o
    // extrato é a fatura de crédito ou o extrato da conta corrente.
    private async resolveCard(userId: string, cardId: string, paymentMethod?: 'CREDIT' | 'DEBIT') {
        const card = await this.cardRepository.findById(cardId)
        if (!card || card.userId !== userId) throw new AppError('Cartão não encontrado', 404)

        if (card.hasCredit && card.hasDebit && !paymentMethod) {
            throw new AppError('Este cartão é combinado (crédito e débito) — informe de qual dos dois é o extrato importado', 400)
        }

        return card
    }

    async preview(userId: string, cardId: string, paymentMethod: 'CREDIT' | 'DEBIT' | undefined, fileBuffer: Buffer): Promise<ImportPreviewRowDTO[]> {
        await this.resolveCard(userId, cardId, paymentMethod)

        const parsed = await parseStatementFile(fileBuffer)
        if (parsed.length === 0) return []

        const externalIds = parsed.map((p) => p.externalId)
        const originalDescriptions = Array.from(new Set(parsed.map((p) => p.rawDescription)))
        // Prefixo do adquirente (ex: "Ifd*") pra cada descrição crua — usado como
        // fallback de categoria quando o sufixo (loja/pedido) muda a cada compra
        // e por isso nunca bate com uma descrição exata já vista.
        const prefixByDescription = new Map<string, string>()
        for (const desc of originalDescriptions) {
            const prefix = extractMerchantPrefix(desc)
            if (prefix) prefixByDescription.set(desc, prefix)
        }
        const uniquePrefixes = Array.from(new Set(prefixByDescription.values()))

        // Pendências candidatas a "essa é a mesma conta" — agrupadas por
        // tipo+mês do lançamento pra buscar uma vez só por combinação usada no
        // lote (um extrato normalmente cobre só um mês, às vezes dois ou três).
        const pendingKeyOf = (type: 'INCOME' | 'EXPENSE', date: Date) => `${type}:${date.getFullYear()}-${date.getMonth()}`
        const pendingKeys = Array.from(new Set(parsed.map((p) => pendingKeyOf(p.type, p.date))))

        const [existingExternalIds, exactSuggestions, prefixSuggestions, pendingCandidateEntries] = await Promise.all([
            this.transactionRepository.findExistingExternalIds(userId, externalIds),
            this.transactionRepository.findMostRecentByOriginalDescriptions(userId, originalDescriptions),
            this.transactionRepository.findMostRecentByDescriptionPrefixes(userId, uniquePrefixes),
            Promise.all(
                pendingKeys.map(async (key): Promise<[string, PendingCandidate[]]> => {
                    const [type, ym] = key.split(':')
                    const [year, month] = ym.split('-').map(Number)
                    const monthStart = new Date(year, month, 1)
                    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999)
                    const candidates = await this.transactionRepository.findPendingCandidatesByCard(
                        userId,
                        cardId,
                        type as 'INCOME' | 'EXPENSE',
                        monthStart,
                        monthEnd,
                    )
                    return [key, candidates]
                }),
            ),
        ])

        const existingSet = new Set(existingExternalIds)
        const exactSuggestionMap = new Map(exactSuggestions.map((s) => [s.originalDescription, s]))
        const prefixSuggestionMap = new Map(prefixSuggestions.map((s) => [s.prefix, s]))
        const pendingCandidatesByKey = new Map(pendingCandidateEntries)

        return parsed.map((row) => {
            const exactSuggestion = exactSuggestionMap.get(row.rawDescription)
            const prefix = prefixByDescription.get(row.rawDescription)
            const prefixSuggestion = prefix ? prefixSuggestionMap.get(prefix) : undefined
            // Parsers de PDF por banco já sabem reconhecer a parcela no formato
            // deles — só cai na heurística genérica (sufixo "N/M") se o parser
            // de origem (OFX/CSV/XLSX) não souber dizer.
            const installmentInfo = row.installments
                ? { installments: row.installments, currentInstallment: row.currentInstallment, cleanDescription: row.cleanDescription }
                : extractInstallmentInfo(row.rawDescription)

            const pendingCandidates = pendingCandidatesByKey.get(pendingKeyOf(row.type, row.date)) ?? []
            const pendingMatch = findBestPendingMatch(pendingCandidates, row.rawDescription, row.amount)

            return {
                externalId: row.externalId,
                date: row.date.toISOString(),
                amount: row.amount,
                type: row.type,
                originalDescription: row.rawDescription,
                // O nome só é reaproveitado no match exato — no match por prefixo o
                // estabelecimento muda a cada compra, então sugerir o nome anterior
                // enganaria o usuário.
                suggestedDescription: exactSuggestion?.description ?? installmentInfo?.cleanDescription ?? row.rawDescription,
                suggestedCategoryId: exactSuggestion?.categoryId ?? prefixSuggestion?.categoryId ?? null,
                isDuplicate: existingSet.has(row.externalId),
                installments: installmentInfo?.installments,
                currentInstallment: installmentInfo?.currentInstallment,
                pendingMatch: pendingMatch ? { id: pendingMatch.id, description: pendingMatch.description, amount: pendingMatch.amount } : null,
            }
        })
    }

    async confirm(userId: string, cardId: string, paymentMethod: 'CREDIT' | 'DEBIT' | undefined, rows: ConfirmImportRowDTO[]): Promise<ConfirmImportResult> {
        const card = await this.resolveCard(userId, cardId, paymentMethod)
        if (rows.length === 0) return { createdCount: 0, settledCount: 0, skippedCount: 0, createdExternalIds: [], rowErrors: [] }

        const externalIds = rows.map((r) => r.externalId)
        const existingExternalIds = new Set(await this.transactionRepository.findExistingExternalIds(userId, externalIds))

        // Já importada antes (ex: extrato de meses sobrepostos) não é um
        // problema — pula sem contar como erro nem bloquear o resto do lote.
        const toProcess = rows.filter((r) => !existingExternalIds.has(r.externalId))
        const skippedCount = rows.length - toProcess.length

        // Fase 1 — valida tudo ANTES de gravar qualquer coisa. Se alguma linha
        // tiver problema (pendência inválida, duplicata
        // dentro do próprio lote), não confirma nenhuma: melhor a pessoa corrigir
        // e reenviar tudo de novo do que importar pela metade e perder o resto
        // silenciosamente.
        const rowErrors: Array<{ externalId: string; message: string }> = []
        const seenInBatch = new Set<string>()
        const pendingByExternalId = new Map<string, Awaited<ReturnType<typeof this.transactionService.findById>>>()

        for (const row of toProcess) {
            if (seenInBatch.has(row.externalId)) {
                rowErrors.push({ externalId: row.externalId, message: 'Duplicada dentro do próprio arquivo importado' })
                continue
            }
            seenInBatch.add(row.externalId)

            if (row.settlePendingId) {
                try {
                    const pending = await this.transactionService.findById(userId, row.settlePendingId)
                    if (pending.status !== 'PENDING' || pending.cardId !== cardId) {
                        rowErrors.push({ externalId: row.externalId, message: 'A pendência selecionada não está mais disponível para conciliar' })
                        continue
                    }
                    pendingByExternalId.set(row.externalId, pending)
                } catch {
                    rowErrors.push({ externalId: row.externalId, message: 'Pendência selecionada não encontrada' })
                }
            }
            // Linha sem categoria não é mais erro: vira lançamento sem categoria
            // e cai na caixa de entrada pra ser categorizada depois.
        }

        if (rowErrors.length > 0) {
            return { createdCount: 0, settledCount: 0, skippedCount, createdExternalIds: [], rowErrors }
        }

        // Fase 2 — tudo validado, agora grava de fato. Lado crédito (entra em
        // fatura, fica pendente até pagar) vs lado débito (já saiu da conta,
        // entra direto como pago) — mesma regra usada na criação manual.
        const isCreditSide = card.hasCredit && (!card.hasDebit || paymentMethod === 'CREDIT')

        let createdCount = 0
        let settledCount = 0
        const createdExternalIds: string[] = []
        const createdIds: string[] = []
        const settledOriginals: Array<{ id: string; status: 'PENDING' | 'PAID' | 'CANCELLED'; amount: number; date: Date; originalDescription?: string; externalId?: string }> = []

        try {
            for (const row of toProcess) {
                try {
                    if (row.settlePendingId) {
                        const pending = pendingByExternalId.get(row.externalId)!
                        settledOriginals.push({
                            id: pending.id,
                            status: pending.status,
                            amount: Number(pending.amount),
                            date: pending.date,
                            originalDescription: pending.originalDescription ?? undefined,
                            externalId: pending.externalId ?? undefined,
                        })
                        await this.transactionService.update(userId, row.settlePendingId, {
                            status: 'PAID',
                            amount: row.amount,
                            date: new Date(row.date),
                            originalDescription: row.originalDescription,
                            externalId: row.externalId,
                        })
                        settledCount++
                    } else {
                        const created = await this.transactionService.create(userId, {
                            description: row.description,
                            amount: row.amount,
                            type: row.type,
                            status: row.type === 'EXPENSE' && isCreditSide ? 'PENDING' : 'PAID',
                            date: new Date(row.date),
                            categoryId: row.categoryId ?? null,
                            categorizedBy: row.categorizedBy,
                            cardId,
                            paymentMethod,
                            originalDescription: row.originalDescription,
                            externalId: row.externalId,
                            installments: row.installments,
                            currentInstallment: row.currentInstallment,
                        })
                        createdIds.push(created.id)
                        createdCount++
                        createdExternalIds.push(row.externalId)
                    }
                } catch (error: any) {
                    // Corrida rara: mesmo FITID inserido por outra chamada entre a
                    // checagem e este create/update.
                    throw Object.assign(new Error(error?.message ?? 'Falha ao salvar'), { externalId: row.externalId })
                }
            }
        } catch (error: any) {
            // Algo falhou no meio do lote — desfaz tudo que essa chamada já
            // tinha criado/alterado em vez de deixar a importação pela metade.
            await Promise.allSettled(createdIds.map((id) => this.transactionService.delete(userId, id)))
            await Promise.allSettled(settledOriginals.map((s) => this.transactionService.update(userId, s.id, {
                status: s.status,
                amount: s.amount,
                date: s.date,
                originalDescription: s.originalDescription,
                externalId: s.externalId,
            })))

            return {
                createdCount: 0,
                settledCount: 0,
                skippedCount,
                createdExternalIds: [],
                rowErrors: [{ externalId: error?.externalId ?? '', message: 'Não foi possível salvar esse lançamento — nada desse lote foi importado, tente de novo' }],
            }
        }

        return { createdCount, settledCount, skippedCount, createdExternalIds, rowErrors: [] }
    }
}
