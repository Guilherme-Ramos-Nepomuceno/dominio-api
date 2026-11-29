import { injectable, inject } from 'tsyringe'
import { pluggyAmountInAccountCurrency } from '../utils/pluggy-amount'
import { looksLikeCreditCardPaymentEcho } from '../utils/pluggy-payment-echo'
import { PluggyClient } from 'pluggy-sdk'
import { CategorizedBy } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { encrypt, decrypt } from '../config/crypto'
import { IPluggyRepository, PluggyPendingWithMapping, PluggyIdentityEntry } from '../types/protocols/pluggy-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { ITransactionImportUseCase, ConfirmImportRowDTO } from '../types/usecases/transaction-import.usecase'
import { ITransactionUseCase } from '../types/usecases/transaction.usecase'
import { ICategorizationUseCase } from '../types/usecases/categorization.usecase'
import { IEventUseCase } from '../types/usecases/event.usecase'
import { PluggyConnectionWithItems } from '../types/protocols/pluggy-repository.protocol'
import {
    IPluggyUseCase,
    PluggyConnectionStatusDTO,
    PluggyItemStatusDTO,
    PluggyAccountDTO,
    PluggyPendingRowDTO,
    SyncResultDTO,
    SyncSkippedDTO,
    ConfirmPendingResultDTO,
} from '../types/usecases/pluggy.usecase'
import { INVOICE_PAYMENT_CATEGORY_NAME } from '../utils/system-categories'
import { directSyncConfirmableIds } from '../utils/direct-sync'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { IPluggyBankSyncUseCase } from '../types/usecases/pluggy-bank-sync.usecase'
import { IRefundUseCase } from './refund.service'
import { looksLikeRefundDescription } from '../utils/refund'
import { env } from '../config/env'
import { PLUGGY_WEBHOOK_SECRET_HEADER, generateWebhookSecret, hashWebhookSecret, pluggyWebhookUrl } from '../utils/pluggy-webhook'
import { findBestPendingForPayment } from '../utils/pending-payment-match'
import { ITEM_DELETED_STATUS, itemHealth } from '../utils/pluggy-item-health'
import { IPluggyInvestmentUseCase } from '../types/usecases/pluggy-investment.usecase'
import { PluggyItem } from '@prisma/client'

// Reconcilia transações que mudaram de status (ex: pendente -> efetivada)
// desde a última sincronização — mesma folga recomendada pela doc da Pluggy.
// O banco pode mandar uma compra dias depois da data dela (o BB chegou a
// 5,6 dias, em lote): buscar só os últimos dias desde o sync anterior perdia
// essas de vez. O que já existe, está na fila ou foi descartado é pulado.
const RECONCILIATION_WINDOW_DAYS = 10

// Sync automático (ao abrir o app) só roda se o último sync de algum item foi
// há mais que isso — evita bater na Pluggy a cada abertura.
const AUTO_SYNC_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000
// Um webhook só (evento `all`) cobre item/updated, item/error, item/deleted e
// transactions/deleted|updated — um registro por conexão em vez de cinco.
export const PLUGGY_WEBHOOK_EVENT = 'all'

function isNotFound(error: any): boolean {
    return error?.code === 404 || error?.status === 404 || error?.response?.status === 404
}

function healthFields(item: Pick<PluggyItem, 'bankStatus' | 'bankErrorCode' | 'consentExpiresAt' | 'bankUpdatedAt'>, now: Date = new Date()) {
    const health = itemHealth(item, now)
    return {
        health: health.state,
        healthReason: health.reason,
        bankStatus: item.bankStatus,
        consentExpiresAt: item.consentExpiresAt?.toISOString() ?? null,
        consentDaysLeft: health.consentDaysLeft,
        bankUpdatedAt: item.bankUpdatedAt?.toISOString() ?? null,
    }
}

// Trava mais velha que isso é de um processo que morreu no meio (deploy,
// timeout) — ignorada em vez de travar o sync pra sempre.
const SYNC_LOCK_STALE_MS = 30 * 60 * 1000

function toPendingRowDTO(row: PluggyPendingWithMapping, manualMatch?: { description: string; date: Date; status?: string } | null): PluggyPendingRowDTO {
    return {
        id: row.id,
        externalId: row.externalId,
        date: row.date.toISOString(),
        amount: Number(row.amount),
        type: row.type,
        originalDescription: row.originalDescription,
        suggestedDescription: row.suggestedDescription,
        suggestedCategoryId: row.suggestedCategoryId,
        suggestionSource: row.suggestionSource ?? null,
        pluggyCategory: row.pluggyCategory ?? null,
        description: row.description,
        categoryId: row.categoryId,
        include: row.include,
        isDuplicate: false,
        pendingMatch: null,
        cardId: row.accountMapping.cardId,
        paymentMethod: row.accountMapping.paymentMethod ?? undefined,
        itemId: row.accountMapping.itemId,
        matchedInvoiceCardId: row.matchedInvoiceCardId ?? undefined,
        matchedInvoiceMonth: row.matchedInvoiceMonth ?? undefined,
        invoicePaymentDecision: row.invoicePaymentDecision ?? undefined,
        matchedTransferCardId: row.matchedTransferCardId ?? undefined,
        matchedTransferMemberId: row.matchedTransferMemberId ?? undefined,
        matchedManualTransactionId: row.matchedManualTransactionId ?? undefined,
        matchedManualTransactionDescription: manualMatch?.description,
        matchedManualTransactionDate: manualMatch?.date.toISOString(),
        // PENDING = é o pagamento de uma conta das pendências (Sim dá baixa
        // nela); PAID = transferência já lançada na mão (Sim só vincula).
        matchedManualTransactionStatus: manualMatch?.status === 'PENDING' ? 'PENDING' : manualMatch ? 'PAID' : undefined,
        duplicateDecision: row.duplicateDecision ?? undefined,
    }
}

// Categoria que chega na confirmação igual à sugerida no sync = sugestão
// automática aceita como veio (a fonte da sugestão — RULE, HISTORY, PLUGGY...;
// PLUGGY em linha antiga, sem a fonte gravada); diferente = a pessoa escolheu
// (MANUAL). Sem categoria, a origem fica nula de qualquer jeito (ver
// TransactionService).
function categorizedByForPending(
    row: { suggestedCategoryId: string | null; suggestionSource?: CategorizedBy | null },
    categoryId: string | null,
): CategorizedBy | undefined {
    if (!categoryId) return undefined
    return categoryId === row.suggestedCategoryId ? (row.suggestionSource ?? 'PLUGGY') : 'MANUAL'
}

const INVOICE_MATCH_TOLERANCE = 0.02
const MANUAL_DUPLICATE_TOLERANCE_DAYS = 3
const DAY_MS = 24 * 60 * 60 * 1000

// Só dígitos — CPF/CNPJ e número de conta vêm formatados de jeitos diferentes
// dependendo de onde a Pluggy tira o dado (conta mapeada vs. paymentData de
// uma transação), então compara sempre a forma "crua". `paymentData` vem de
// `t: any` (resposta crua da Pluggy) — alguns conectores mandam
// accountNumber/documentNumber como number em vez de string, então converte
// antes de usar .replace (senão quebra a sincronização inteira num throw).
function onlyDigits(value: string | number | null | undefined): string | undefined {
    if (value === null || value === undefined) return undefined
    const digits = String(value).replace(/\D/g, '')
    return digits.length > 0 ? digits : undefined
}

type TransferMatch = {
    cardId: string
    memberUserId?: string
    // Destino identificado é o lado CRÉDITO de um cartão combinado — um PIX/TED
    // pra essa conta é pagamento de fatura desse cartão, não uma transferência
    // comum entre contas correntes.
    isInvoiceSide: boolean
}

// Registro de identidade: mapa de CPF/CNPJ e de número de conta (só dígitos)
// -> TODAS as contas já mapeadas donas daquele documento/número (lista, não
// uma só) — uma pessoa com várias contas próprias mapeadas compartilha o
// MESMO CPF entre todas elas, então um CPF sozinho não identifica uma conta
// específica; só serve quando resolve pra exatamente uma candidata (fora a
// própria conta de origem). Construído uma vez por sync a partir de todas as
// contas da família.
function buildIdentityRegistry(entries: PluggyIdentityEntry[]) {
    const byDoc = new Map<string, PluggyIdentityEntry[]>()
    const byAccount = new Map<string, PluggyIdentityEntry[]>()
    for (const entry of entries) {
        const doc = onlyDigits(entry.taxNumber)
        if (doc) byDoc.set(doc, [...(byDoc.get(doc) ?? []), entry])
        const account = onlyDigits(entry.transferNumber)
        if (account) byAccount.set(account, [...(byAccount.get(account) ?? []), entry])
    }
    return { byDoc, byAccount }
}

// `documentNumber` do payer/receiver da Pluggy NÃO é uma string solta — é um
// objeto `{ type: "CPF" | "CNPJ", value: "123.456.789-09" }`. Só `accountNumber`
// é mesmo um escalar. Sem isso, `onlyDigits` recebia o objeto inteiro,
// `String({...})` virava "[object Object]" e o match nunca batia com nada.
function extractDocumentValue(doc: { value?: string | number } | string | number | null | undefined): string | number | null | undefined {
    if (doc && typeof doc === 'object') return doc.value
    return doc
}

// Sinal direto da própria Pluggy pra "isso é pagamento de fatura" — mais
// confiável que tentar casar CPF/conta do lado cartão de crédito, porque
// conta do tipo cartão (ao contrário de conta corrente) normalmente NÃO
// carrega CPF/número de conta no paymentData (é um cartão, não uma conta
// bancária com titular identificável da mesma forma) — o match por
// identidade nunca teria como reconhecer esse lado.
function looksLikeSelfInvoicePayment(t: { category?: string; description?: string; descriptionRaw?: string }): boolean {
    const category = (t.category ?? '').toLowerCase()
    const description = `${t.description ?? ''} ${t.descriptionRaw ?? ''}`.toLowerCase()
    return category.includes('credit card payment') || description.includes('fatura')
}

// "Saque no crédito": dinheiro sai do limite do cartão e entra na conta
// corrente na hora, com juros já descontados — por isso os dois lados nunca
// batem em valor exato (o par comum por valor não reconhece). Cada banco
// tende a usar uma descrição fixa própria pra isso; hoje só reconhece o
// padrão observado no Nubank — outros bancos podem precisar de um padrão
// novo aqui quando aparecer um caso real.
function looksLikeCreditCashAdvance(t: { description?: string }, mappingPaymentMethod: string | null, type: 'INCOME' | 'EXPENSE'): boolean {
    const description = (t.description ?? '').trim().toLowerCase()
    if (mappingPaymentMethod === 'DEBIT' && type === 'INCOME') return description === 'crédito em conta'
    if (mappingPaymentMethod === 'CREDIT' && type === 'EXPENSE') return description === 'saldo adicionado na sua conta do nubank'
    return false
}

// Entre as faturas em aberto de um cartão, qual delas esse pagamento
// provavelmente quita. Com só uma aberta não tem dúvida; com mais de uma
// (cartão com fatura de dois meses pendente ao mesmo tempo), desempata pelo
// mês da própria data do pagamento — não arrisca palpite quando nem isso
// bate com nenhuma das abertas.
function resolveInvoiceMonth(
    openInvoiceTotals: Map<string, { cardId: string; month: string; total: number }>,
    cardId: string,
    paymentDate: string,
): { cardId: string; month: string } | undefined {
    const byCard = Array.from(openInvoiceTotals.values()).filter((entry) => entry.cardId === cardId)
    if (byCard.length === 1) return byCard[0]
    const paymentMonth = new Date(paymentDate).toISOString().slice(0, 7)
    return byCard.find((entry) => entry.month === paymentMonth)
}

function matchTransferCounterpart(
    registry: ReturnType<typeof buildIdentityRegistry>,
    userId: string,
    ownCardId: string,
    // Lado específico da conta de ORIGEM (não só o cartão) — num cartão
    // combinado, débito e crédito são duas contas mapeadas diferentes que
    // compartilham o MESMO cardId. Só exclui o candidato que é literalmente
    // essa mesma conta (mesmo cardId + mesmo lado); um PIX da conta débito
    // pro lado crédito do MESMO cartão é justamente pagamento de fatura, não
    // deve ser descartado por "cardId === ownCardId".
    ownPaymentMethod: string | null,
    counterpart: { documentNumber?: { value?: string | number } | string | number; accountNumber?: string | number } | undefined,
): TransferMatch | undefined {
    if (!counterpart) return undefined
    const doc = onlyDigits(extractDocumentValue(counterpart.documentNumber))
    const account = onlyDigits(counterpart.accountNumber)
    // Conta é mais específica que CPF — um CPF pode bater em VÁRIAS contas
    // mapeadas ao mesmo tempo (mesma pessoa, contas diferentes), então só
    // prioriza CPF quando não tem número de conta pra desambiguar.
    const candidates = (account ? registry.byAccount.get(account) : undefined) ?? (doc ? registry.byDoc.get(doc) : undefined) ?? []
    const others = candidates.filter((entry) => !(entry.cardId === ownCardId && entry.paymentMethod === ownPaymentMethod))
    // Nenhuma candidata, ou mais de uma (CPF ambíguo entre contas próprias
    // sem número de conta pra desempatar) — não arrisca um palpite errado.
    if (others.length !== 1) return undefined
    const entry = others[0]
    return {
        cardId: entry.cardId,
        memberUserId: entry.userId !== userId ? entry.userId : undefined,
        isInvoiceSide: entry.paymentMethod === 'CREDIT',
    }
}

@injectable()
export class PluggyService implements IPluggyUseCase {
    constructor(
        @inject(TOKENS.PluggyRepository)
        private pluggyRepository: IPluggyRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.TransactionImportService)
        private transactionImportService: ITransactionImportUseCase,
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository)
        private familyRepository: IFamilyRepository,
        @inject(TOKENS.CategorizationService)
        private categorizationService: ICategorizationUseCase,
        @inject(TOKENS.EventService)
        private eventService: IEventUseCase,
        @inject(TOKENS.SettingRepository)
        private settingRepository: ISettingRepository,
        // Saldo, limite, faturas e quitação vindos do banco. Opcional só pra
        // não obrigar os testes antigos a montar o serviço inteiro.
        @inject(TOKENS.PluggyBankSyncService)
        private bankSyncService?: IPluggyBankSyncUseCase,
        @inject(TOKENS.RefundService)
        private refundService?: IRefundUseCase,
        @inject(TOKENS.PluggyInvestmentService)
        private investmentService?: IPluggyInvestmentUseCase,
    ) { }

    // Estorno ganha a categoria da compra estornada (de onde desconta). Nunca
    // derruba o sync/confirmação.
    private async linkRefundsSafe(userId: string) {
        if (!this.refundService) return
        try {
            await this.refundService.linkRefunds(userId)
        } catch (error: any) {
            console.error('[pluggy.refund] falha ao ligar estornos às compras:', error?.message ?? error)
        }
    }

    // Falha falando com o banco (fatura, limite) nunca derruba o sync das
    // transações — no pior caso a tela mostra o último retrato que deu certo.
    private async syncBankData(userId: string, mapping: { id: string; pluggyAccountId: string; cardId: string; paymentMethod: 'CREDIT' | 'DEBIT' | null; invoicesReconciledAt?: Date | null }, client: PluggyClient) {
        if (!this.bankSyncService) return
        try {
            await this.bankSyncService.syncAccount(userId, { ...mapping, invoicesReconciledAt: mapping.invoicesReconciledAt ?? null }, client)
        } catch (error: any) {
            console.error(`[pluggy.bank-sync] falha na conta ${mapping.pluggyAccountId}:`, error?.message ?? error)
        }
    }

    private async settleBankPaidInvoices(userId: string) {
        if (!this.bankSyncService) return
        try {
            await this.bankSyncService.settlePaidInvoices(userId)
        } catch (error: any) {
            console.error('[pluggy.bank-sync] falha ao dar baixa nas faturas pagas:', error?.message ?? error)
        }
    }

    // Todos os ids de conta PERSONAL da família (inclui o próprio usuário) —
    // registro de identidade de transferência é por família, não só por
    // usuário, já que cada um conecta a própria Pluggy separadamente.
    private async getFamilyMemberUserIds(userId: string): Promise<string[]> {
        const user = await this.userRepository.findById(userId)
        if (!user?.familyId) return [userId]
        const family = await this.familyRepository.findFamilyById(user.familyId)
        if (!family) return [userId]
        return family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
    }

    // "Transferência" exclui dos totais (dinheiro só mudou de conta minha pra
    // minha); "Transferência Familiar" não exclui (dinheiro saiu/entrou de
    // verdade da minha conta) — mesma regra do ensureSystemCategory do frontend.
    private async ensureTransferCategory(userId: string, type: 'INCOME' | 'EXPENSE', isFamily: boolean): Promise<string> {
        const name = isFamily ? 'Transferência Familiar' : 'Transferência'
        const icon = isFamily ? 'UsersThree' : type === 'EXPENSE' ? 'HandArrowUp' : 'HandArrowDown'
        const excludedFromTotals = !isFamily

        const categories = await this.categoryRepository.findAll(userId)
        const existing = categories.find((c) => c.name === name && c.type === type)
        if (existing) {
            if (existing.excludedFromTotals !== excludedFromTotals) {
                await this.categoryRepository.update(existing.id, { excludedFromTotals })
            }
            return existing.id
        }

        const created = await this.categoryRepository.create({ userId, name, color: '#3b82f6', type, icon, excludedFromTotals })
        return created.id
    }

    // Mesmo padrão de "Transferência" — dinheiro não mudou de patrimônio de
    // verdade (saiu do limite do próprio cartão, entrou na própria conta),
    // só que com juros embutidos, então cada lado (EXPENSE no cartão, INCOME
    // na conta) tem sua própria categoria, excluída dos totais.
    private async ensureCreditCashAdvanceCategory(userId: string, type: 'INCOME' | 'EXPENSE'): Promise<string> {
        const name = 'Saque no Crédito'
        const icon = type === 'EXPENSE' ? 'HandArrowUp' : 'HandArrowDown'

        const categories = await this.categoryRepository.findAll(userId)
        const existing = categories.find((c) => c.name === name && c.type === type)
        if (existing) {
            if (!existing.excludedFromTotals) await this.categoryRepository.update(existing.id, { excludedFromTotals: true })
            return existing.id
        }

        const created = await this.categoryRepository.create({ userId, name, color: '#f59e0b', type, icon, excludedFromTotals: true })
        return created.id
    }

    // Mesmo padrão "find then create" do ensureSystemCategory já usado pra
    // "Transferência"/"Transferência Familiar" — só que essa categoria não
    // tem um método exposto reutilizável, então repete o padrão aqui.
    private async ensureInvoicePaymentCategory(userId: string): Promise<string> {
        const categories = await this.categoryRepository.findAll(userId)
        const existing = categories.find((c) => c.name === INVOICE_PAYMENT_CATEGORY_NAME && c.type === 'EXPENSE')
        if (existing) {
            // Categoria pode ter sido criada manualmente antes de excludedFromTotals
            // existir (ex: usuário pré-criou "Pagamento de Fatura" na mão) — conserta
            // a flag em vez de deixar essa categoria escapando da exclusão dos totais.
            if (!existing.excludedFromTotals) await this.categoryRepository.update(existing.id, { excludedFromTotals: true })
            return existing.id
        }

        const created = await this.categoryRepository.create({
            userId,
            name: INVOICE_PAYMENT_CATEGORY_NAME,
            color: '#3b82f6',
            type: 'EXPENSE',
            icon: 'Receipt',
            excludedFromTotals: true,
        })
        return created.id
    }

    // Soma, por cartão de crédito + mês calendário da data da compra, o total
    // ainda pendente — mesmo critério que `payFullInvoice`/`payPartialInvoice`
    // já usam (não por `invoiceId`), pra garantir que o que eu bato aqui é
    // exatamente o que seria marcado como pago depois. Soma tanto compras já
    // confirmadas (Transaction PENDING de verdade) quanto compras que a
    // Pluggy já trouxe mas a pessoa ainda não revisou/confirmou — o
    // reconhecimento de pagamento de fatura não pode depender de já ter
    // revisado cada compra uma por uma antes.
    private async computeOpenInvoiceTotals(userId: string) {
        const pending = await this.transactionRepository.findAll({ userId, status: 'PENDING' })
        const totals = new Map<string, { cardId: string; month: string; total: number }>()

        for (const t of pending) {
            if (!t.card?.hasCredit || !t.cardId) continue
            const d = new Date(t.date)
            const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            const key = `${t.cardId}:${month}`
            const entry = totals.get(key) ?? { cardId: t.cardId, month, total: 0 }
            entry.total += Number(t.amount)
            totals.set(key, entry)
        }

        const pluggyPending = await this.pluggyRepository.findPendingByUserId(userId)
        for (const row of pluggyPending) {
            if (row.type !== 'EXPENSE' || row.accountMapping.paymentMethod !== 'CREDIT') continue
            const d = new Date(row.date)
            const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
            const key = `${row.accountMapping.cardId}:${month}`
            const entry = totals.get(key) ?? { cardId: row.accountMapping.cardId, month, total: 0 }
            entry.total += Number(row.amount)
            totals.set(key, entry)
        }

        return totals
    }

    private async requireConnection(userId: string) {
        const connection = await this.pluggyRepository.findConnectionByUserId(userId)
        if (!connection) throw new AppError('Conecte sua conta Pluggy antes de continuar', 404)
        return connection
    }

    private async clientFor(userId: string) {
        const connection = await this.requireConnection(userId)
        const clientId = decrypt(connection.clientIdCiphertext)
        const clientSecret = decrypt(connection.clientSecretCiphertext)
        return { connection, client: new PluggyClient({ clientId, clientSecret }) }
    }

    // Registra (uma vez por conexão) o webhook `item/updated` na aplicação
    // Pluggy da pessoa. Sem API_PUBLIC_URL (ex: dev local) não faz nada. Uma
    // falha aqui nunca derruba quem chamou — no pior caso o app continua
    // sincronizando só ao abrir, como antes, e tenta de novo no próximo sync.
    private async ensureWebhook(connection: { id: string; webhookId?: string | null; webhookEvent?: string | null }, client: PluggyClient): Promise<void> {
        if (!env.API_PUBLIC_URL) return
        if (connection.webhookId && connection.webhookEvent === PLUGGY_WEBHOOK_EVENT) return
        try {
            // Registro antigo (só `item/updated`): troca o evento no mesmo
            // webhook, mantendo URL e segredo. Se ele sumiu da Pluggy, cria outro.
            if (connection.webhookId) {
                try {
                    await client.updateWebhook(connection.webhookId, { event: PLUGGY_WEBHOOK_EVENT })
                    await this.pluggyRepository.setWebhookEvent(connection.id, PLUGGY_WEBHOOK_EVENT)
                    connection.webhookEvent = PLUGGY_WEBHOOK_EVENT
                    return
                } catch (error: any) {
                    if (!isNotFound(error)) throw error
                }
            }
            const secret = generateWebhookSecret()
            const webhook = await client.createWebhook(PLUGGY_WEBHOOK_EVENT, pluggyWebhookUrl(env.API_PUBLIC_URL, connection.id), {
                [PLUGGY_WEBHOOK_SECRET_HEADER]: secret,
            })
            await this.pluggyRepository.setWebhook(connection.id, webhook.id, hashWebhookSecret(secret), PLUGGY_WEBHOOK_EVENT)
            connection.webhookId = webhook.id
            connection.webhookEvent = PLUGGY_WEBHOOK_EVENT
        } catch (error: any) {
            console.error('[pluggy.webhook] falha ao registrar webhook:', error?.message ?? error)
        }
    }

    // Guarda o que a Pluggy diz do item agora. Item que sumiu de lá (404)
    // vira DELETED; outra falha não muda nada (fica o último estado conhecido).
    private async saveItemHealth(item: { id: string }, client: PluggyClient, raw?: any): Promise<string | null> {
        const now = new Date()
        try {
            const pluggyItem: any = raw ?? (await client.fetchItem((item as { pluggyItemId?: string }).pluggyItemId!))
            const bankStatus: string | null = pluggyItem?.status ?? null
            await this.pluggyRepository.updateItemHealth(item.id, {
                bankStatus,
                bankExecutionStatus: pluggyItem?.executionStatus ?? null,
                bankErrorCode: pluggyItem?.error?.code ?? null,
                consentExpiresAt: pluggyItem?.consentExpiresAt ? new Date(pluggyItem.consentExpiresAt) : null,
                bankUpdatedAt: pluggyItem?.lastUpdatedAt ? new Date(pluggyItem.lastUpdatedAt) : null,
                healthCheckedAt: now,
            })
            return bankStatus
        } catch (error: any) {
            if (isNotFound(error)) {
                await this.pluggyRepository.updateItemHealth(item.id, {
                    bankStatus: ITEM_DELETED_STATUS,
                    bankExecutionStatus: null,
                    bankErrorCode: null,
                    consentExpiresAt: null,
                    bankUpdatedAt: null,
                    healthCheckedAt: now,
                })
                return ITEM_DELETED_STATUS
            }
            console.error('[pluggy.health] falha ao consultar item:', error?.message ?? error)
            return null
        }
    }

    // Um fetchItem por banco, no começo de cada sync. Marca no objeto em
    // memória quem sumiu da Pluggy, pro sync pular esse item em vez de cair
    // inteiro num 404.
    private async refreshItemsHealth(connection: PluggyConnectionWithItems, client: PluggyClient): Promise<void> {
        for (const item of connection.items) {
            const status = await this.saveItemHealth(item, client)
            if (status) item.bankStatus = status
        }
    }

    async refreshItemHealth(userId: string, pluggyItemId: string): Promise<void> {
        const { connection, client } = await this.clientFor(userId)
        const item = connection.items.find((i) => i.pluggyItemId === pluggyItemId)
        if (item) await this.saveItemHealth(item, client)
    }

    async markItemDeleted(userId: string, pluggyItemId: string): Promise<void> {
        const connection = await this.requireConnection(userId)
        const item = connection.items.find((i) => i.pluggyItemId === pluggyItemId)
        if (!item) return
        await this.pluggyRepository.updateItemHealth(item.id, {
            bankStatus: ITEM_DELETED_STATUS,
            bankExecutionStatus: null,
            bankErrorCode: null,
            consentExpiresAt: null,
            bankUpdatedAt: item.bankUpdatedAt,
            healthCheckedAt: new Date(),
        })
    }

    // Antes de excluir a conta: para de ler o banco na Pluggy da pessoa (apaga
    // os itens) e tira o webhook que chama esta API. Por tentativa: a Pluggy
    // fora do ar não pode impedir ninguém de excluir a conta. Nunca lança, e o
    // log não leva dado pessoal.
    async releaseAtPluggy(userId: string): Promise<void> {
        const connection = await this.pluggyRepository.findConnectionByUserId(userId)
        if (!connection) return
        try {
            const client = new PluggyClient({
                clientId: decrypt(connection.clientIdCiphertext),
                clientSecret: decrypt(connection.clientSecretCiphertext),
            })
            for (const item of connection.items) {
                try {
                    await client.deleteItem(item.pluggyItemId)
                } catch (error: any) {
                    if (!isNotFound(error)) console.error('[pluggy.release] falha ao apagar item:', error?.message ?? error)
                }
            }
            if (connection.webhookId) {
                try {
                    await client.deleteWebhook(connection.webhookId)
                } catch (error: any) {
                    if (!isNotFound(error)) console.error('[pluggy.release] falha ao apagar webhook:', error?.message ?? error)
                }
            }
        } catch (error: any) {
            console.error('[pluggy.release] falha ao falar com a Pluggy:', error?.message ?? error)
        }
    }

    async removeItem(userId: string, itemId: string): Promise<void> {
        const { connection, client } = await this.clientFor(userId)
        const item = connection.items.find((i) => i.id === itemId)
        if (!item) throw new AppError('Item não encontrado', 404)

        // Primeiro na Pluggy: se lá falhar, nada muda aqui e a pessoa tenta de
        // novo. Já apagado lá (404) é o resultado que queríamos.
        try {
            await client.deleteItem(item.pluggyItemId)
        } catch (error: any) {
            if (!isNotFound(error)) {
                throw new AppError('A Pluggy não respondeu agora — tente desconectar de novo em instantes', 502)
            }
        }
        await this.pluggyRepository.deleteItem(item.id)
        await this.eventService.trackSafe(userId, 'pluggy_item_removed', {})
    }

    async handleBankTransactionsDeleted(userId: string, pluggyItemId: string, transactionIds: string[]): Promise<number> {
        const connection = await this.requireConnection(userId)
        if (!connection.items.some((i) => i.pluggyItemId === pluggyItemId)) return 0
        const result = await this.pluggyRepository.deletePendingByExternalIdsForItem(pluggyItemId, transactionIds)
        return result.count
    }

    // Corrige data, valor, tipo e descrição do banco — nunca o nome, a
    // categoria ou as decisões que a pessoa já deu na linha.
    async handleBankTransactionsUpdated(userId: string, pluggyItemId: string, transactionIds: string[]): Promise<number> {
        const { connection, client } = await this.clientFor(userId)
        if (!connection.items.some((i) => i.pluggyItemId === pluggyItemId)) return 0
        const pending = await this.pluggyRepository.findPendingByExternalIdsForItem(pluggyItemId, transactionIds)
        let updated = 0
        for (const row of pending) {
            try {
                const t: any = await client.fetchTransaction(row.externalId)
                await this.pluggyRepository.updatePending(row.id, {
                    date: new Date(t.date),
                    amount: Math.abs(pluggyAmountInAccountCurrency(t)),
                    type: t.type === 'DEBIT' ? 'EXPENSE' : 'INCOME',
                    originalDescription: t.descriptionRaw ?? t.description ?? row.originalDescription,
                })
                updated++
            } catch (error: any) {
                // Sumiu entre o aviso e a consulta: some da revisão também.
                if (isNotFound(error)) {
                    await this.pluggyRepository.deletePendingByIds([row.id])
                    updated++
                    continue
                }
                console.error(`[pluggy.webhook] falha atualizando transação ${row.externalId}:`, error?.message ?? error)
            }
        }
        return updated
    }

    async createConnectToken(userId: string, itemId?: string): Promise<{ accessToken: string }> {
        const { connection, client } = await this.clientFor(userId)
        const item = itemId ? connection.items.find((i) => i.id === itemId) : undefined
        if (itemId && !item) throw new AppError('Item não encontrado', 404)
        await this.ensureWebhook(connection, client)
        try {
            // avoidDuplicates: conectar de novo o mesmo banco devolve o item que
            // já existe em vez de criar outro (aí o addItem responde 409).
            // Com item: o widget abre direto nele, pra autorizar de novo.
            const { accessToken } = await client.createConnectToken(item?.pluggyItemId, { clientUserId: userId, avoidDuplicates: true })
            return { accessToken }
        } catch {
            throw new AppError('A Pluggy não liberou a conexão agora — confira suas credenciais e tente de novo', 502)
        }
    }

    async getConnectionStatus(userId: string): Promise<PluggyConnectionStatusDTO> {
        const connection = await this.pluggyRepository.findConnectionByUserId(userId)
        if (!connection) return { connected: false, items: [], webhookActive: false }

        const now = new Date()
        const items: PluggyItemStatusDTO[] = connection.items.map((item) => ({
            id: item.id,
            pluggyItemId: item.pluggyItemId,
            lastSyncedAt: item.lastSyncedAt?.toISOString() ?? null,
            syncFromDate: item.syncFromDate?.toISOString() ?? null,
            ...healthFields(item, now),
            accountMappings: item.accountMappings.map((m) => ({
                id: m.id,
                pluggyAccountId: m.pluggyAccountId,
                cardId: m.cardId,
                paymentMethod: m.paymentMethod ?? undefined,
            })),
        }))

        return { connected: true, items, webhookActive: !!connection.webhookId }
    }

    async saveCredentials(userId: string, clientId: string, clientSecret: string): Promise<void> {
        // Valida a credencial contra a própria Pluggy antes de gravar — evita
        // guardar um par clientId/clientSecret digitado errado sem perceber.
        const client = new PluggyClient({ clientId, clientSecret })
        try {
            await client.fetchConnectors()
        } catch {
            throw new AppError('clientId/clientSecret inválidos — confira no dashboard.pluggy.ai', 400)
        }

        // Trocando de credencial: o webhook antigo fica na aplicação anterior —
        // apaga lá (com a credencial antiga) pra ela não seguir chamando a API.
        const previous = await this.pluggyRepository.findConnectionByUserId(userId)
        if (previous?.webhookId) {
            try {
                const oldClient = new PluggyClient({ clientId: decrypt(previous.clientIdCiphertext), clientSecret: decrypt(previous.clientSecretCiphertext) })
                await oldClient.deleteWebhook(previous.webhookId)
            } catch (error: any) {
                console.error('[pluggy.webhook] falha ao apagar webhook da credencial anterior:', error?.message ?? error)
            }
        }

        const connection = await this.pluggyRepository.upsertConnection(userId, encrypt(clientId), encrypt(clientSecret))
        await this.ensureWebhook({ id: connection.id, webhookId: null }, client)
    }

    async addItem(userId: string, pluggyItemId: string, syncFromDate?: string): Promise<PluggyItemStatusDTO> {
        const existing = await this.pluggyRepository.findItemByPluggyItemId(pluggyItemId)
        if (existing) throw new AppError('Esse banco já está conectado no app', 409)

        const { connection, client } = await this.clientFor(userId)
        let pluggyItem: any
        try {
            pluggyItem = await client.fetchItem(pluggyItemId)
        } catch {
            throw new AppError('Item não encontrado — confira o itemId copiado do dashboard.pluggy.ai', 400)
        }

        const item = await this.pluggyRepository.createItem(connection.id, pluggyItemId, syncFromDate ? new Date(syncFromDate) : undefined)
        await this.saveItemHealth(item, client, pluggyItem)
        await this.ensureWebhook(connection, client)
        return {
            id: item.id,
            pluggyItemId: item.pluggyItemId,
            lastSyncedAt: null,
            syncFromDate: item.syncFromDate?.toISOString() ?? null,
            accountMappings: [],
        }
    }

    async updateItemSyncFromDate(userId: string, itemId: string, syncFromDate: string | null, discardExistingBefore?: boolean): Promise<PluggyItemStatusDTO> {
        const connection = await this.requireConnection(userId)
        const item = connection.items.find((i) => i.id === itemId)
        if (!item) throw new AppError('Item não encontrado', 404)

        const parsedDate = syncFromDate ? new Date(syncFromDate) : null
        await this.pluggyRepository.updateItemSyncFromDate(itemId, parsedDate)
        if (parsedDate && discardExistingBefore) {
            await this.pluggyRepository.deletePendingBefore(itemId, parsedDate)
        }

        // Escolher um corte novo precisa "reabrir" a sincronização a partir
        // dali — senão o próximo sync ignora o corte de novo (só olha pra
        // frente de `lastSyncedAt`) e a pessoa clica em "Sincronizar agora"
        // sem nunca ver as transações do novo período aparecerem. É seguro
        // rodar de novo desde essa data: transações já viradas Transaction ou
        // já pendentes não duplicam (dedup por externalId).
        const updated = parsedDate
            ? await this.pluggyRepository.updateItemLastSyncedAt(itemId, null)
            : await this.pluggyRepository.findItemById(itemId)
        if (!updated) throw new AppError('Item não encontrado', 404)

        return {
            id: updated.id,
            pluggyItemId: updated.pluggyItemId,
            lastSyncedAt: updated.lastSyncedAt?.toISOString() ?? null,
            syncFromDate: updated.syncFromDate?.toISOString() ?? null,
            accountMappings: item.accountMappings.map((m) => ({
                id: m.id,
                pluggyAccountId: m.pluggyAccountId,
                cardId: m.cardId,
                paymentMethod: m.paymentMethod ?? undefined,
            })),
        }
    }

    async listAccounts(userId: string, itemId: string): Promise<PluggyAccountDTO[]> {
        const { connection, client } = await this.clientFor(userId)
        const item = connection.items.find((i) => i.id === itemId)
        if (!item) throw new AppError('Item não encontrado', 404)

        const response: any = await client.fetchAccounts(item.pluggyItemId)
        const accounts: any[] = response?.results ?? response ?? []

        return accounts.map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            subtype: a.subtype,
            balance: a.balance,
        }))
    }

    async mapAccount(userId: string, itemId: string, pluggyAccountId: string, cardId: string, paymentMethod?: 'CREDIT' | 'DEBIT'): Promise<void> {
        const connection = await this.requireConnection(userId)
        const item = connection.items.find((i) => i.id === itemId)
        if (!item) throw new AppError('Item não encontrado', 404)

        const card = await this.cardRepository.findById(cardId)
        if (!card || card.userId !== userId) throw new AppError('Cartão não encontrado', 404)
        if (card.hasCredit && card.hasDebit && !paymentMethod) {
            throw new AppError('Esse cartão é combinado (crédito e débito) — diga qual dos dois lados essa conta representa', 400)
        }

        const alreadyMapped = item.accountMappings.some((m) => m.pluggyAccountId === pluggyAccountId)
        if (alreadyMapped) throw new AppError('Essa conta já está mapeada', 409)

        // Identidade do titular — capturada uma vez aqui pra alimentar o
        // registro de identidade (reconhecer transferência automaticamente
        // depois, sem cadastro manual de chave-pix). Se a Pluggy falhar em
        // devolver a conta por algum motivo, mapeia mesmo assim sem identidade
        // (degrada pra escolha manual, não bloqueia o mapeamento).
        const { client } = await this.clientFor(userId)
        let identity: { ownerName: string | null; taxNumber: string | null; transferNumber: string | null } | undefined
        try {
            const account: any = await client.fetchAccount(pluggyAccountId)
            identity = {
                ownerName: account?.owner ?? null,
                taxNumber: account?.taxNumber ?? null,
                transferNumber: account?.bankData?.transferNumber ?? null,
            }
        } catch {
            identity = undefined
        }

        const mapping = await this.pluggyRepository.createAccountMapping(itemId, pluggyAccountId, cardId, paymentMethod, identity)

        // Limite, fechamento e vencimento já vêm do banco na hora de vincular.
        await this.syncBankData(userId, mapping, client)
        await this.settleBankPaidInvoices(userId)
    }

    // Sempre roda sobre a conexão de `userId` — o controller passa o usuário
    // que fez login, nunca a conta do casal do header (a conexão Pluggy é de
    // uma pessoa).
    async sync(userId: string, options: { auto?: boolean; source?: 'webhook' } = {}): Promise<SyncResultDTO | SyncSkippedDTO> {
        const auto = options.auto === true
        const fromWebhook = options.source === 'webhook'
        // Nenhum dos dois é a pessoa esperando na tela: erro vira evento, não exceção.
        const background = auto || fromWebhook
        const now = new Date()
        const props: Record<string, string | boolean> = fromWebhook ? { auto, source: 'webhook' } : { auto }
        const skip = async (reason: SyncSkippedDTO['reason']): Promise<SyncSkippedDTO> => {
            if (reason !== 'NO_CONNECTION') await this.eventService.trackSafe(userId, 'pluggy_sync_skipped', { ...props, reason })
            return { skipped: true, reason, created: 0 }
        }

        const connection = await this.pluggyRepository.findConnectionByUserId(userId)
        const hasMappedItem = !!connection?.items.some((item) => item.accountMappings.length > 0)
        if (background && (!connection || !hasMappedItem)) return skip('NO_CONNECTION')
        if (!connection) throw new AppError('Conecte sua conta Pluggy antes de continuar', 404)

        if (auto) {
            const lastSyncedAt = Math.max(0, ...connection.items.map((item) => item.lastSyncedAt?.getTime() ?? 0))
            if (lastSyncedAt > 0 && now.getTime() - lastSyncedAt < AUTO_SYNC_MIN_INTERVAL_MS) return skip('RECENT')
        }

        // Manual também respeita a trava — dois syncs ao mesmo tempo gerariam
        // pendências/sugestões em dobro em cima da mesma "foto".
        const acquired = await this.pluggyRepository.tryAcquireSyncLock(connection.id, now, new Date(now.getTime() - SYNC_LOCK_STALE_MS))
        if (!acquired) return skip('IN_PROGRESS')

        try {
            const client = new PluggyClient({
                clientId: decrypt(connection.clientIdCiphertext),
                clientSecret: decrypt(connection.clientSecretCiphertext),
            })
            // Conexões criadas antes do webhook existir ganham o seu aqui.
            await this.ensureWebhook(connection, client)
            await this.refreshItemsHealth(connection, client)
            const result = await this.runSync(userId, connection, client)
            const autoConfirmedCount = await this.confirmDirectSync(userId)
            await this.syncInvestmentsSafe(userId, connection, client)
            await this.eventService.trackSafe(userId, 'pluggy_sync_completed', { ...props, created: result.created, autoConfirmed: autoConfirmedCount })
            return { created: result.created, skipped: false, skippedCount: result.skipped, autoConfirmedCount }
        } catch (error) {
            await this.eventService.trackSafe(userId, 'pluggy_sync_failed', props)
            // Automático roda no login (e o do webhook, sem ninguém olhando) —
            // uma falha da Pluggy não pode virar erro na cara da pessoa; fica
            // registrada no evento acima.
            if (background) {
                console.error(`[pluggy.sync] sync ${fromWebhook ? 'do webhook' : 'automático'} falhou:`, (error as any)?.message ?? error)
                return { skipped: true, reason: 'FAILED', created: 0 }
            }
            throw error
        } finally {
            await this.pluggyRepository.releaseSyncLock(connection.id, now)
        }
    }

    // Investimentos nunca derrubam o sync das transações.
    private async syncInvestmentsSafe(userId: string, connection: PluggyConnectionWithItems, client: PluggyClient): Promise<void> {
        if (!this.investmentService) return
        try {
            const items = connection.items.filter((item) => item.bankStatus !== ITEM_DELETED_STATUS)
            await this.investmentService.syncInvestments(userId, client, items)
        } catch (error: any) {
            console.error('[pluggy.sync] investimentos falharam:', error?.message ?? error)
        }
    }

    // Sincronização direta ligada: confirma o que não depende de uma decisão
    // da pessoa (ver utils/direct-sync.ts). Uma falha aqui não derruba a
    // sincronização — o que não entrou continua na revisão, como sem a opção.
    private async confirmDirectSync(userId: string): Promise<number> {
        try {
            const settings = await this.settingRepository.findByUserId(userId)
            if (!settings?.pluggyDirectSync) return 0

            const pending = await this.pluggyRepository.findPendingByUserId(userId)
            const ids = directSyncConfirmableIds(
                pending
                    .filter((r) => r.include)
                    .map((r) => ({
                        id: r.id,
                        type: r.type,
                        amount: Number(r.amount),
                        date: r.date,
                        cardId: r.accountMapping.cardId,
                        matchedInvoiceCardId: r.matchedInvoiceCardId,
                        invoicePaymentDecision: r.invoicePaymentDecision,
                        matchedManualTransactionId: r.matchedManualTransactionId,
                        duplicateDecision: r.duplicateDecision,
                        matchedTransferCardId: r.matchedTransferCardId,
                    })),
            )
            if (ids.length === 0) return 0

            const result = await this.confirmPending(userId, ids)
            return result.createdCount + result.settledCount + result.linkedCount
        } catch (error: any) {
            console.error('[pluggy.sync] sincronização direta falhou:', error?.message ?? error)
            return 0
        }
    }

    private async runSync(userId: string, connection: PluggyConnectionWithItems, client: PluggyClient): Promise<{ created: number; skipped: number }> {
        let created = 0
        let skipped = 0

        // Calculado uma vez por sync (não por transação) — todo o lote é
        // comparado contra a mesma "foto" do que está pendente nos cartões de
        // crédito no momento em que o sync começou.
        const openInvoiceTotals = await this.computeOpenInvoiceTotals(userId)

        // Registro de identidade (CPF/CNPJ + número de conta de todas as
        // contas já mapeadas por mim e pela família) — usado pra reconhecer
        // transferência PIX/TED automaticamente, sem cadastro manual.
        const familyUserIds = await this.getFamilyMemberUserIds(userId)
        const identityRegistry = buildIdentityRegistry(await this.pluggyRepository.findIdentityRegistry(familyUserIds))

        // Contas a pagar/receber em aberto — uma linha do banco pode ser o
        // pagamento de uma delas ("Produto caixa" pago como "PREV CAIXA").
        // Cada pendência é sugerida pra uma linha só por sync.
        // Falhar aqui só tira a sugestão, nunca o sync.
        const syncNow = new Date()
        let pendingBills: Awaited<ReturnType<ITransactionRepository['findPendingBillsForMatching']>> = []
        try {
            pendingBills = (await this.transactionRepository.findPendingBillsForMatching(userId, new Date(syncNow.getTime() - 150 * DAY_MS), new Date(syncNow.getTime() + 45 * DAY_MS))) ?? []
        } catch (error: any) {
            console.error('[pluggy.sync] falha buscando pendências para conciliar:', error?.message ?? error)
        }
        const suggestedPendingBillIds = new Set<string>()

        for (const item of connection.items) {
            if (item.accountMappings.length === 0) continue
            // Apagado na Pluggy: buscar transações daria 404 e derrubaria o sync
            // dos outros bancos. A tela mostra o item como desconectado.
            if (item.bankStatus === ITEM_DELETED_STATUS) continue

            // Já sincronizou antes: só busca desde a última vez (com folga de
            // reconciliação). Primeira vez: respeita o corte escolhido pra esse
            // item (`syncFromDate`) em vez de puxar todo o histórico disponível
            // (até 12 meses) de uma vez só.
            const dateFrom = item.lastSyncedAt
                ? new Date(item.lastSyncedAt.getTime() - RECONCILIATION_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
                : item.syncFromDate
                  ? item.syncFromDate.toISOString().slice(0, 10)
                  : undefined

            for (const mapping of item.accountMappings) {
                await this.syncBankData(userId, mapping, client)

                const transactions: any[] = await client.fetchAllTransactions(mapping.pluggyAccountId, dateFrom ? { dateFrom } : undefined)
                if (transactions.length === 0) continue

                const existingReal = new Set([
                    ...(await this.transactionRepository.findExistingExternalIds(userId, transactions.map((t) => t.id))),
                    // Descartado pela pessoa: conta como resolvido.
                    ...(await this.transactionRepository.findIgnoredExternalIds(userId, transactions.map((t) => t.id))),
                ])
                const existingPending = new Set(
                    await this.pluggyRepository.findExistingPendingExternalIds(transactions.map((t) => t.id)),
                )
                // Já virou Transaction de verdade — não tem mais o que fazer com ela.
                // Já pendente, por outro lado, ainda passa pelo cálculo abaixo: só não
                // gera uma linha nova, mas o match de fatura é reavaliado (ex: uma
                // melhoria no algoritmo depois que a linha já existia).
                const toProcess = transactions.filter((t) => !existingReal.has(t.id))
                skipped += transactions.length - toProcess.length
                if (toProcess.length === 0) continue

                // Sugestão de categoria/nome em lote pela fonte única
                // (CategorizationService) — mesma usada no import de extrato.
                const suggestionResults = await this.categorizationService.suggestMany(
                    userId,
                    toProcess.map((t) => ({
                        description: t.descriptionRaw ?? t.description,
                        type: t.type === 'DEBIT' ? ('EXPENSE' as const) : ('INCOME' as const),
                        amount: Math.abs(pluggyAmountInAccountCurrency(t)),
                        // Categoria crua da Pluggy — fonte PLUGGY (mapa aprendido/padrão).
                        pluggyCategory: typeof t.category === 'string' ? t.category : null,
                    })),
                )

                for (const [index, t] of toProcess.entries()) {
                  try {
                    const rawDescription: string = t.descriptionRaw ?? t.description
                    const { suggestion, suggestedDescription } = suggestionResults[index]

                    // A Pluggy já manda a direção explícita (`t.type`: DEBIT = saiu da
                    // conta/entrou na fatura, CREDIT = entrou) — mais confiável que
                    // inferir pelo sinal de `amount`, que tem convenção diferente por
                    // tipo de conta (documentado como fonte comum de confusão).
                    // Em reais: compra em outra moeda usa o valor convertido pelo banco.
                    const amount = pluggyAmountInAccountCurrency(t)
                    const type: 'INCOME' | 'EXPENSE' = t.type === 'DEBIT' ? 'EXPENSE' : 'INCOME'

                    // "Pagamento recebido" do lado cartão de crédito é só o espelho,
                    // visto de dentro do cartão, do MESMO PIX que já paga a fatura —
                    // não é dinheiro novo entrando. Já é tratado pelo lado débito
                    // (caixa de "pagamento de fatura") ou, quando não veio de uma
                    // conta que a gente acompanha, pelo botão manual de pagar fatura
                    // na tela de faturas. Mostrar aqui duplicaria a mesma baixa como
                    // se fosse uma receita de verdade. A quitação agora vem do próprio
                    // banco (faturas da Pluggy), então esse espelho não serve pra nada.
                    const isCreditAccount = mapping.paymentMethod === 'CREDIT' || (mapping as { accountType?: string | null }).accountType === 'CREDIT' || !!t.creditCardMetadata
                    if (isCreditAccount && type === 'INCOME' && looksLikeCreditCardPaymentEcho(t)) {
                        if (existingPending.has(t.id)) await this.pluggyRepository.deletePendingByExternalIds([t.id])
                        skipped++
                        continue
                    }

                    const isCashAdvance = looksLikeCreditCashAdvance(t, mapping.paymentMethod, type)

                    // Entrada no cartão de crédito que não é o pagamento da fatura
                    // (já descartado acima) só pode ser crédito a favor: estorno,
                    // cashback, anuidade/IOF devolvidos. Na conta, só quando o
                    // próprio banco escreve "estorno".
                    const isRefundEntry = type === 'INCOME' && !isCashAdvance && (isCreditAccount || looksLikeRefundDescription(rawDescription))
                    const refundCategoryId = isRefundEntry && this.refundService ? await this.refundService.ensureRefundCategory(userId) : undefined

                    // CPF/CNPJ ou número de conta de quem recebeu (despesa) ou enviou
                    // (receita) bate com uma conta já mapeada — minha ou de um
                    // familiar. Recalculado em todo sync (mesmo pra pendência já
                    // existente): é só a SUGESTÃO de destino que o seletor
                    // pré-preenche, nunca a categoria/decisão em si, e a escolha
                    // local da pessoa sempre tem prioridade no frontend — não corre
                    // risco de sobrescrever nada que ela já tenha decidido.
                    const counterpart = type === 'EXPENSE' ? t.paymentData?.receiver : t.paymentData?.payer
                    const transferMatch = matchTransferCounterpart(identityRegistry, userId, mapping.cardId, mapping.paymentMethod, counterpart)

                    // "Isso parece pagamento de fatura" — dois sinais independentes:
                    // (1) valor batendo com o pendente de UM cartão+mês só (bancos
                    // reais raramente mandam a palavra "fatura" na descrição, então o
                    // valor é o sinal forte por si só); (2) o destino identificado por
                    // CPF/conta é o lado crédito de um cartão — um PIX pra essa conta é
                    // sempre pagamento de fatura, mesmo que o valor seja parcial e não
                    // bata exato com o total pendente. Os dois só geram sugestão — a
                    // pessoa sempre confirma Sim/Não antes de qualquer baixa acontecer.
                    let matchedInvoiceCardId: string | undefined
                    let matchedInvoiceMonth: string | undefined
                    if (type === 'EXPENSE') {
                        const candidates = Array.from(openInvoiceTotals.values()).filter(
                            (entry) => Math.abs(entry.total - Math.abs(amount)) <= INVOICE_MATCH_TOLERANCE,
                        )
                        if (candidates.length === 1) {
                            matchedInvoiceCardId = candidates[0].cardId
                            matchedInvoiceMonth = candidates[0].month
                        } else if (transferMatch?.isInvoiceSide) {
                            const resolved = resolveInvoiceMonth(openInvoiceTotals, transferMatch.cardId, t.date)
                            if (resolved) {
                                matchedInvoiceCardId = resolved.cardId
                                matchedInvoiceMonth = resolved.month
                            }
                        } else if (
                            mapping.paymentMethod === 'DEBIT' &&
                            looksLikeSelfInvoicePayment(t) &&
                            item.accountMappings.some((m) => m.cardId === mapping.cardId && m.paymentMethod === 'CREDIT')
                        ) {
                            // PIX/débito saindo da conta corrente pra pagar a fatura do
                            // MESMO cartão combinado (débito+crédito no mesmo Card) —
                            // não precisa de identidade nenhuma, o cartão de destino já
                            // é o próprio.
                            const resolved = resolveInvoiceMonth(openInvoiceTotals, mapping.cardId, t.date)
                            if (resolved) {
                                matchedInvoiceCardId = resolved.cardId
                                matchedInvoiceMonth = resolved.month
                            }
                        }
                    }

                    // "Essa transferência já foi lançada manualmente?" — mesmo
                    // cartão + valor exato + data próxima (±3 dias) de uma
                    // transação já PAGA e sem externalId ainda, categorizada como
                    // transferência/pagamento de fatura. Cobre o caso comum de a
                    // pessoa registrar a transferência na hora (tela /transfer) e
                    // só depois o extrato do banco confirmar a mesma movimentação.
                    const manualMatch = await this.transactionRepository.findManualTransferDuplicate(
                        userId,
                        mapping.cardId,
                        Math.abs(amount),
                        new Date(t.date),
                        MANUAL_DUPLICATE_TOLERANCE_DAYS,
                    )
                    let matchedManualTransactionId = manualMatch?.id

                    // "Isso é o pagamento de uma conta das pendências?" — só na
                    // conta (débito), quando nada mais explicou a linha (fatura,
                    // transferência, já lançada). Mesma regra da tela de
                    // pendentes: mesma conta + valor + data perto do vencimento.
                    if (!matchedManualTransactionId && !matchedInvoiceCardId && !transferMatch && !isCreditAccount && pendingBills.length > 0) {
                        const bill = findBestPendingForPayment(
                            { id: t.id, description: rawDescription, originalDescription: null, amount: Math.abs(amount), date: new Date(t.date), type, cardId: mapping.cardId },
                            pendingBills.filter((b) => !suggestedPendingBillIds.has(b.id)),
                        )
                        if (bill) {
                            matchedManualTransactionId = bill.id
                            suggestedPendingBillIds.add(bill.id)
                        }
                    }

                    if (existingPending.has(t.id)) {
                        // A fatura do banco só aparece na compra quando a fatura fecha.
                        if (t.creditCardMetadata?.billId) await this.pluggyRepository.setPendingBillId(t.id, t.creditCardMetadata.billId)
                        await this.pluggyRepository.refreshMatchIfUndecided(t.id, {
                            matchedInvoiceCardId: matchedInvoiceCardId ?? null,
                            matchedInvoiceMonth: matchedInvoiceMonth ?? null,
                        })
                        await this.pluggyRepository.refreshManualMatchIfUndecided(t.id, matchedManualTransactionId ?? null)
                        // Se a linha ainda estiver sem categoria nenhuma (nunca foi
                        // tocada), fecha a categorização agora também — não só a
                        // sugestão de destino — pra pendência antiga (de antes desse
                        // match existir) não ficar presa sem categoria pra sempre.
                        const categoryIdIfUnset =
                            transferMatch && !transferMatch.isInvoiceSide
                                ? await this.ensureTransferCategory(userId, type, !!transferMatch.memberUserId)
                                : isCashAdvance
                                  ? await this.ensureCreditCashAdvanceCategory(userId, type)
                                  : refundCategoryId
                        await this.pluggyRepository.refreshTransferMatch(t.id, {
                            matchedTransferCardId: transferMatch?.cardId ?? null,
                            matchedTransferMemberId: transferMatch?.memberUserId ?? null,
                            categoryIdIfUnset,
                        })
                        continue
                    }

                    // Destino é o lado crédito de um cartão: fica pra decisão Sim/Não
                    // do pagamento de fatura (matchedInvoiceCardId acima), não vira
                    // "Transferência" — senão as duas sugestões brigariam na revisão.
                    let categoryId = suggestion?.categoryId ?? null
                    if (transferMatch && !transferMatch.isInvoiceSide) {
                        categoryId = await this.ensureTransferCategory(userId, type, !!transferMatch.memberUserId)
                    } else if (isCashAdvance) {
                        categoryId = await this.ensureCreditCashAdvanceCategory(userId, type)
                    } else if (refundCategoryId) {
                        categoryId = refundCategoryId
                    }

                    // Origem da sugestão só quando a categoria pré-preenchida é a
                    // própria sugestão (transferência/saque reconhecidos acima são
                    // decisão do sistema — continuam como PLUGGY na confirmação).
                    const fromSuggestion = !!suggestion && categoryId === suggestion.categoryId
                    if (fromSuggestion && suggestion!.source === 'RULE' && suggestion!.ruleId) {
                        await this.categorizationService.recordRuleHits([suggestion!.ruleId])
                    }

                    await this.pluggyRepository.upsertPendingTransaction({
                        accountMappingId: mapping.id,
                        pluggyCategory: typeof t.category === 'string' ? t.category : null,
                        suggestionSource: fromSuggestion ? suggestion!.source : null,
                        externalId: t.id,
                        pluggyBillId: t.creditCardMetadata?.billId ?? null,
                        date: new Date(t.date),
                        amount: Math.abs(amount),
                        type,
                        originalDescription: rawDescription,
                        suggestedDescription: suggestedDescription ?? rawDescription,
                        suggestedCategoryId: categoryId,
                        description: suggestedDescription ?? rawDescription,
                        categoryId,
                        include: true,
                        matchedInvoiceCardId,
                        matchedInvoiceMonth,
                        matchedTransferCardId: transferMatch?.cardId,
                        matchedTransferMemberId: transferMatch?.memberUserId,
                        matchedManualTransactionId,
                    })
                    created++
                  } catch (error: any) {
                    // Um formato inesperado numa transação (ex: campo que a Pluggy
                    // manda como number em vez de string pra esse conector
                    // específico) não pode travar a sincronização inteira — loga e
                    // segue pras próximas, essa transação só fica de fora dessa vez.
                    console.error(`[pluggy.sync] falha processando transação ${t?.id}:`, error?.message ?? error)
                    skipped++
                  }
                }
            }

            await this.pluggyRepository.updateItemLastSyncedAt(item.id, new Date())
        }

        await this.autoCategorizeUnmatchedTransferPairs(userId)
        await this.suppressInvoicePaymentEchoes(userId)
        await this.settleBankPaidInvoices(userId)
        await this.linkRefundsSafe(userId)

        return { created, skipped }
    }

    // Complementa o match por CPF/conta (que falha quando a pessoa tem várias
    // contas próprias mapeadas sob o mesmo CPF, sem número de conta suficiente
    // pra desambiguar): pareia por valor exato + data mais próxima entre
    // pendências de contas diferentes — mesma lógica do `pairTransfers` do
    // frontend (usado pra "Transferências identificadas"), só que aqui já
    // fecha a sugestão de categoria em vez de só exibir o par. O lado a
    // fechar precisa estar com categoria null (nunca foi tocado, ou a pessoa
    // removeu de propósito — tratado igual, é seguro sugerir de novo); o
    // contraparte pode já estar categorizado como Transferência (não mexe
    // nele de novo) ou também null (aí fecha os dois).
    private async autoCategorizeUnmatchedTransferPairs(userId: string): Promise<void> {
        const TRANSFER_PAIR_MAX_DIFF_MS = 3 * 24 * 60 * 60 * 1000

        const expenseCategoryId = await this.ensureTransferCategory(userId, 'EXPENSE', false)
        const incomeCategoryId = await this.ensureTransferCategory(userId, 'INCOME', false)
        const transferCategoryIds = new Set(
            (await this.categoryRepository.findAll(userId))
                .filter((c) => c.name === 'Transferência' || c.name === 'Transferência Familiar')
                .map((c) => c.id),
        )

        const pending = await this.pluggyRepository.findPendingByUserId(userId)
        const isOpenSlot = (r: PluggyPendingWithMapping) => r.categoryId === null || transferCategoryIds.has(r.categoryId ?? '')
        const consumed = new Set<string>()

        const fillSide = async (type: 'EXPENSE' | 'INCOME', ownCategoryId: string, otherCategoryId: string) => {
            const otherType = type === 'EXPENSE' ? 'INCOME' : 'EXPENSE'
            const toFill = pending.filter((r) => r.type === type && r.categoryId === null && !consumed.has(r.id))
            const candidates = pending.filter((r) => r.type === otherType && isOpenSlot(r) && !consumed.has(r.id))

            for (const row of toFill) {
                let bestIndex = -1
                let bestDiff = Infinity
                candidates.forEach((candidate, index) => {
                    if (candidate.accountMapping.cardId === row.accountMapping.cardId) return
                    if (Number(candidate.amount) !== Number(row.amount)) return
                    const diff = Math.abs(candidate.date.getTime() - row.date.getTime())
                    if (diff <= TRANSFER_PAIR_MAX_DIFF_MS && diff < bestDiff) {
                        bestDiff = diff
                        bestIndex = index
                    }
                })
                if (bestIndex < 0) continue
                const [match] = candidates.splice(bestIndex, 1)
                consumed.add(row.id)
                consumed.add(match.id)

                await this.pluggyRepository.updatePending(row.id, { categoryId: ownCategoryId, suggestedCategoryId: ownCategoryId })
                if (match.categoryId === null) {
                    await this.pluggyRepository.updatePending(match.id, { categoryId: otherCategoryId, suggestedCategoryId: otherCategoryId })
                }
            }
        }

        await fillSide('EXPENSE', expenseCategoryId, incomeCategoryId)
        await fillSide('INCOME', incomeCategoryId, expenseCategoryId)
    }

    // Quando o lado débito de um cartão combinado já foi reconhecido como
    // pagamento da própria fatura (matchedInvoiceCardId aponta pro mesmo
    // cartão), o espelho no lado crédito — mesmo cartão, mesmo valor, mesmo
    // instante — é sempre o mesmo evento visto de dentro do cartão, nunca
    // dinheiro novo. Não dá pra confiar só na categoria bruta da Pluggy pra
    // reconhecer isso (varia por banco: "Credit card payment" na Nubank,
    // "Shopping" no Inter) — aqui usa o próprio pareamento valor+data como
    // sinal, então cobre qualquer banco sem precisar de um padrão por conector.
    private async suppressInvoicePaymentEchoes(userId: string): Promise<void> {
        const ECHO_MAX_DIFF_MS = 3 * 24 * 60 * 60 * 1000

        const pending = await this.pluggyRepository.findPendingByUserId(userId)
        const selfPayExpenses = pending.filter(
            (r) => r.type === 'EXPENSE' && r.accountMapping.paymentMethod === 'DEBIT' && r.matchedInvoiceCardId === r.accountMapping.cardId,
        )
        if (selfPayExpenses.length === 0) return

        const echoes = pending.filter((r) => {
            if (r.type !== 'INCOME' || r.accountMapping.paymentMethod !== 'CREDIT') return false
            return selfPayExpenses.some(
                (expense) =>
                    expense.accountMapping.cardId === r.accountMapping.cardId &&
                    Number(expense.amount) === Number(r.amount) &&
                    Math.abs(expense.date.getTime() - r.date.getTime()) <= ECHO_MAX_DIFF_MS,
            )
        })
        if (echoes.length > 0) await this.pluggyRepository.deletePendingByExternalIds(echoes.map((r) => r.externalId))
    }

    // Busca descrição/data da transação manual candidata a duplicata, pra
    // mostrar na revisão ("essa é a transferência X de [data] que você já
    // registrou?") — só o id fica salvo na pendência, o resto é buscado aqui.
    private async attachManualMatch(row: PluggyPendingWithMapping): Promise<PluggyPendingRowDTO> {
        if (!row.matchedManualTransactionId) return toPendingRowDTO(row)
        const tx = await this.transactionRepository.findById(row.matchedManualTransactionId)
        return toPendingRowDTO(row, tx ? { description: tx.description, date: tx.date, status: tx.status } : null)
    }

    async listPending(userId: string): Promise<PluggyPendingRowDTO[]> {
        const rows = await this.pluggyRepository.findPendingByUserId(userId)
        // Uma consulta para todas as candidatas a duplicata — antes era uma
        // por linha, todas em paralelo, e uma fila grande (100+) esgotava o
        // pool de conexões do Prisma.
        const matchIds = [...new Set(rows.map((r) => r.matchedManualTransactionId).filter((id): id is string => !!id))]
        const matches = new Map((await this.transactionRepository.findSummariesByIds(matchIds)).map((tx) => [tx.id, tx]))
        return rows.map((row) => {
            if (!row.matchedManualTransactionId) return toPendingRowDTO(row)
            const tx = matches.get(row.matchedManualTransactionId)
            return toPendingRowDTO(row, tx ? { description: tx.description, date: tx.date, status: tx.status } : null)
        })
    }

    async updatePending(userId: string, pendingId: string, updates: { description?: string; categoryId?: string | null; include?: boolean; invoicePaymentDecision?: 'YES' | 'NO' | null; duplicateDecision?: 'YES' | 'NO' | null }): Promise<PluggyPendingRowDTO> {
        const [row] = await this.pluggyRepository.findPendingByIds(userId, [pendingId])
        if (!row) throw new AppError('Transação pendente não encontrada', 404)
        if (updates.categoryId) {
            const category = await this.categoryRepository.findById(updates.categoryId)
            if (!category || category.userId !== userId) throw new AppError('Categoria não encontrada', 404)
        }

        const updated = await this.pluggyRepository.updatePending(pendingId, updates)
        return this.attachManualMatch({ ...updated, accountMapping: row.accountMapping })
    }

    async countPending(userId: string): Promise<number> {
        return this.pluggyRepository.countPendingByUserId(userId)
    }

    async confirmPending(userId: string, pendingIds: string[]): Promise<ConfirmPendingResultDTO> {
        const allRows = await this.pluggyRepository.findPendingByIds(userId, pendingIds)
        if (allRows.length === 0) return { createdCount: 0, settledCount: 0, linkedCount: 0, skippedCount: 0, createdExternalIds: [], rowErrors: [] }

        let createdCount = 0
        let settledCount = 0
        let linkedCount = 0
        let skippedCount = 0
        const createdExternalIds: string[] = []
        const rowErrors: Array<{ pendingId: string; message: string }> = []
        const toDelete: string[] = []

        // Confirmadas como "é pagamento de fatura": marca as compras já
        // existentes daquele cartão/mês como pagas (reaproveita o mesmo
        // "pagar fatura" que a tela de faturas já usa) E registra o próprio
        // débito na conta corrente sob uma categoria exclusiva — senão o
        // saldo dessa conta nunca refletiria que o dinheiro saiu de verdade.
        // Uma chamada por cartão+mês único, mesmo que mais de uma linha tenha
        // batido no mesmo (não deveria acontecer na prática, mas não custa
        // proteger contra pagar a mesma fatura duas vezes).
        const invoicePaymentRows = allRows.filter((r) => r.invoicePaymentDecision === 'YES' && r.matchedInvoiceCardId && r.matchedInvoiceMonth)
        const invoicePaymentGroups = new Map<string, { cardId: string; month: string; rows: PluggyPendingWithMapping[] }>()
        for (const row of invoicePaymentRows) {
            const key = `${row.matchedInvoiceCardId}:${row.matchedInvoiceMonth}`
            const group = invoicePaymentGroups.get(key) ?? { cardId: row.matchedInvoiceCardId!, month: row.matchedInvoiceMonth!, rows: [] }
            group.rows.push(row)
            invoicePaymentGroups.set(key, group)
        }

        const invoicePaymentCategoryId = invoicePaymentGroups.size > 0 ? await this.ensureInvoicePaymentCategory(userId) : null

        for (const group of invoicePaymentGroups.values()) {
            try {
                // Compras que a Pluggy já trouxe pro mesmo cartão+mês mas a
                // pessoa ainda não confirmou/categorizou individualmente — o
                // reconhecimento de pagamento de fatura não depende mais de
                // já ter revisado cada uma primeiro (ver computeOpenInvoiceTotals),
                // então dar baixa na fatura precisa varrer e importar essas
                // também, direto como pagas, usando a categoria já sugerida
                // quando existe (nunca inventa uma) — e sem categoria quando não
                // existe (cai na caixa de entrada), em vez de ficar de fora.
                const allPending = await this.pluggyRepository.findPendingByUserId(userId)
                const siblingPurchases = allPending.filter(
                    (r) =>
                        r.type === 'EXPENSE' &&
                        r.accountMapping.paymentMethod === 'CREDIT' &&
                        r.accountMapping.cardId === group.cardId &&
                        `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, '0')}` === group.month &&
                        !group.rows.some((gr) => gr.id === r.id),
                )
                for (const purchase of siblingPurchases) {
                    const purchaseCategoryId = purchase.categoryId ?? purchase.suggestedCategoryId ?? null
                    await this.transactionService.create(userId, {
                        description: purchase.description,
                        amount: Number(purchase.amount),
                        type: 'EXPENSE',
                        status: 'PAID',
                        date: purchase.date,
                        categoryId: purchaseCategoryId,
                        categorizedBy: categorizedByForPending(purchase, purchaseCategoryId),
                        cardId: purchase.accountMapping.cardId,
                        paymentMethod: purchase.accountMapping.paymentMethod ?? undefined,
                        originalDescription: purchase.originalDescription,
                        externalId: purchase.externalId,
                    })
                }
                if (siblingPurchases.length > 0) await this.pluggyRepository.deletePendingByIds(siblingPurchases.map((r) => r.id))

                try {
                    await this.transactionService.payFullInvoice(userId, group.cardId, group.month)
                } catch (error: any) {
                    // Nada REAL pendente pra marcar (pode já ter sido tudo
                    // coberto pela varredura acima) — não é uma falha.
                    if (!(error instanceof AppError) || error.statusCode !== 400) throw error
                }
                for (const row of group.rows) {
                    await this.transactionService.create(userId, {
                        description: row.description,
                        amount: Number(row.amount),
                        type: 'EXPENSE',
                        status: 'PAID',
                        date: row.date,
                        categoryId: invoicePaymentCategoryId!,
                        categorizedBy: 'RULE',
                        cardId: row.accountMapping.cardId,
                        paymentMethod: row.accountMapping.paymentMethod ?? undefined,
                        originalDescription: row.originalDescription,
                        externalId: row.externalId,
                    })
                }
                settledCount += group.rows.length
                toDelete.push(...group.rows.map((r) => r.id))
            } catch (error: any) {
                for (const row of group.rows) {
                    rowErrors.push({ pendingId: row.id, message: error?.message ?? 'Não foi possível dar baixa na fatura' })
                }
            }
        }

        // Confirmadas como "já lancei isso na mão antes": só vincula o
        // externalId na transação manual existente, sem criar nada novo — evita
        // duplicar uma movimentação que já está no saldo/histórico.
        // Se a existente for uma conta das pendências, "Sim" é dar baixa nela
        // com os dados do banco. Se ela já foi resolvida de outro jeito nesse
        // meio-tempo (paga com outro lançamento, apagada), a linha entra como
        // lançamento novo, como se a pessoa tivesse dito "não".
        const duplicateLinkRows = allRows.filter(
            (r) => r.duplicateDecision === 'YES' && r.matchedManualTransactionId && !invoicePaymentRows.includes(r),
        )
        const fallbackRows: PluggyPendingWithMapping[] = []
        for (const row of duplicateLinkRows) {
            try {
                const existing = await this.transactionRepository.findById(row.matchedManualTransactionId!)
                const alreadyLinked = !!existing?.externalId && existing.externalId !== row.externalId
                if (!existing || existing.userId !== userId || existing.status === 'CANCELLED' || alreadyLinked) {
                    fallbackRows.push(row)
                    continue
                }
                if (existing.status === 'PENDING') {
                    await this.transactionRepository.update(existing.id, {
                        status: 'PAID',
                        amount: Number(row.amount),
                        date: row.date,
                        cardId: row.accountMapping.cardId,
                        paymentMethod: row.accountMapping.paymentMethod ?? null,
                        externalId: row.externalId,
                        originalDescription: row.originalDescription,
                        ...(!existing.categoryId && row.categoryId ? { categoryId: row.categoryId, categorizedBy: 'MANUAL' as CategorizedBy, categorizedAt: new Date() } : {}),
                    })
                    settledCount++
                } else {
                    await this.transactionRepository.update(existing.id, { externalId: row.externalId })
                    linkedCount++
                }
                toDelete.push(row.id)
            } catch (error: any) {
                rowErrors.push({ pendingId: row.id, message: error?.message ?? 'Não foi possível vincular a transação já existente' })
            }
        }

        const rows = allRows.filter((r) => !invoicePaymentRows.includes(r) && (!duplicateLinkRows.includes(r) || fallbackRows.includes(r)))

        const groups = new Map<string, { cardId: string; paymentMethod?: 'CREDIT' | 'DEBIT'; rows: PluggyPendingWithMapping[] }>()
        for (const row of rows) {
            const key = `${row.accountMapping.cardId}:${row.accountMapping.paymentMethod ?? ''}`
            const group = groups.get(key) ?? { cardId: row.accountMapping.cardId, paymentMethod: row.accountMapping.paymentMethod ?? undefined, rows: [] }
            group.rows.push(row)
            groups.set(key, group)
        }

        for (const group of groups.values()) {
            const pendingByExternalId = new Map(group.rows.map((r) => [r.externalId, r.id]))
            // Confirma toda linha incluída, com ou sem categoria — sem categoria
            // vira lançamento normal que cai na caixa de entrada (registro sem
            // atrito), em vez de ficar presa na fila da Pluggy.
            const categorizedRows = group.rows.filter((r) => r.include)
            const confirmRows: ConfirmImportRowDTO[] = categorizedRows.map((r) => ({
                externalId: r.externalId,
                date: r.date.toISOString(),
                amount: Number(r.amount),
                type: r.type,
                originalDescription: r.originalDescription,
                description: r.description,
                categoryId: r.categoryId ?? null,
                categorizedBy: categorizedByForPending(r, r.categoryId),
            }))

            // Não incluídas (`include: false`) saem da fila mesmo sem confirmar
            // nada — a pessoa decidiu explicitamente não importar.
            const excluded = group.rows.filter((r) => !r.include)

            if (confirmRows.length === 0) {
                toDelete.push(...excluded.map((r) => r.id))
                continue
            }

            const result = await this.transactionImportService.confirm(userId, group.cardId, group.paymentMethod, confirmRows)

            if (result.rowErrors.length > 0) {
                for (const e of result.rowErrors) {
                    const pendingId = pendingByExternalId.get(e.externalId)
                    if (pendingId) rowErrors.push({ pendingId, message: e.message })
                }
                toDelete.push(...excluded.map((r) => r.id))
                continue
            }

            // Aprende o mapa "categoria da Pluggy → categoria da conta" com o que
            // a pessoa confirmou (escolhida ou aceita) — vira fonte PLUGGY nas
            // próximas sincronizações.
            for (const r of categorizedRows) {
                if (!r.pluggyCategory || !r.categoryId) continue
                try {
                    await this.categorizationService.learnPluggyCategory(userId, r.pluggyCategory, r.categoryId)
                } catch (error: any) {
                    console.error('[pluggy.confirm] falha ao aprender mapa de categoria:', error?.message ?? error)
                }
            }

            createdCount += result.createdCount
            skippedCount += result.skippedCount
            createdExternalIds.push(...result.createdExternalIds)
            toDelete.push(...categorizedRows.map((r) => r.id))
            toDelete.push(...excluded.map((r) => r.id))
        }

        // Desmarcadas: descartadas de propósito — o sync não as traz de volta.
        const ignored = allRows.filter((r) => !r.include && toDelete.includes(r.id)).map((r) => r.externalId)
        if (ignored.length > 0) await this.transactionRepository.ignoreExternalIds(userId, ignored)
        if (toDelete.length > 0) await this.pluggyRepository.deletePendingByIds(Array.from(new Set(toDelete)))

        // Compra recém-confirmada já vai pra fatura do banco e, se essa fatura
        // já foi paga, sai de pendente na hora.
        if (this.bankSyncService) {
            try {
                const allPendingTouched = allRows.map((r) => ({ externalId: r.externalId, pluggyBillId: r.pluggyBillId ?? null }))
                await this.bankSyncService.assignBillInvoices(userId, allPendingTouched)
            } catch (error: any) {
                console.error('[pluggy.bank-sync] falha ao pôr compras na fatura do banco:', error?.message ?? error)
            }
            await this.settleBankPaidInvoices(userId)
        }
        await this.linkRefundsSafe(userId)

        return { createdCount, settledCount, linkedCount, skippedCount, createdExternalIds, rowErrors }
    }
}
