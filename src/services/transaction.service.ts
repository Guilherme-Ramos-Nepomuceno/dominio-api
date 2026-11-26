import { injectable, inject } from 'tsyringe'
import { ITransactionRepository, TransactionWithDetails } from '../types/protocols/transaction-repository.protocol'
import { ITransactionUseCase, CreateTransactionDTO, TransactionFiltersDTO, TransferToFamilyMemberDTO, CreateTransactionForFamilyMemberDTO } from '../types/usecases/transaction.usecase'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { IInvoiceUseCase } from '../types/usecases/invoice.usecase'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { getPlanPeriod, normalizeMonthStartDay } from '../utils/plan-period'
import { ICategorizationUseCase, RuleSuggestion, RuleConflict } from '../types/usecases/categorization.usecase'
import { TOKENS } from '../containers/constants'
import { IRefundUseCase } from './refund.service'
import { AppError } from '../errors/AppError'
import { normalizeMerchantKey } from '../utils/merchant-key'
import { CategorizedBy, Transaction } from '@prisma/client'

// Campos derivados que TODA criação de transação precisa ter: merchantKey (a
// partir da descrição original do banco, ou da descrição quando não houver) e
// a origem da categoria (null quando está sem categoria).
function withDerivedFields<T extends { description: string; originalDescription?: string | null; categoryId?: string | null; categorizedBy?: CategorizedBy | null }>(
    data: T,
    defaultCategorizedBy: CategorizedBy = 'MANUAL',
) {
    return {
        ...data,
        categoryId: data.categoryId ?? null,
        merchantKey: normalizeMerchantKey(data.originalDescription || data.description),
        categorizedBy: data.categoryId ? (data.categorizedBy ?? defaultCategorizedBy) : null,
        categorizedAt: data.categoryId ? new Date() : null,
    }
}

@injectable()
export class TransactionService implements ITransactionUseCase {
    constructor(
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository)
        private familyRepository: IFamilyRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
        @inject(TOKENS.InvoiceService)
        private invoiceService: IInvoiceUseCase,
        // Opcional só pra não obrigar todo teste antigo a montar o mock — no
        // container é sempre injetado.
        @inject(TOKENS.SettingRepository)
        private settingRepository?: ISettingRepository,
        @inject(TOKENS.CategorizationService)
        private categorizationService?: ICategorizationUseCase,
        @inject(TOKENS.RefundService)
        private refundService?: IRefundUseCase,
    ) { }

    // Cartão, categoria e transação-mãe vindos do cliente precisam ser de um dos
    // donos permitidos (a conta ativa e, na edição, o dono da transação) — sem
    // isso dava pra pendurar lançamento no cartão/categoria de outra pessoa e
    // receber os dados dela de volta no include da resposta.
    private async assertOwnedRefs(
        ownerIds: string[],
        refs: { cardId?: string | null; categoryId?: string | null; parentId?: string | null },
    ) {
        if (refs.cardId) {
            const card = await this.cardRepository.findById(refs.cardId)
            if (!card || !ownerIds.includes(card.userId)) throw new AppError('Cartão não encontrado', 404)
        }
        if (refs.categoryId) {
            const category = await this.categoryRepository.findById(refs.categoryId)
            if (!category || !ownerIds.includes(category.userId)) throw new AppError('Categoria não encontrada', 404)
        }
        if (refs.parentId) {
            const parent = await this.transactionRepository.findById(refs.parentId)
            if (!parent || !ownerIds.includes(parent.userId)) throw new AppError('Transação não encontrada', 404)
        }
    }

    // Destino de estorno escolhido à mão: precisa ser categoria de despesa da conta.
    private async assertRefundTarget(userId: string, refundCategoryId: string | null | undefined) {
        if (!refundCategoryId) return
        const category: any = await this.categoryRepository.findById(refundCategoryId)
        if (!category || category.userId !== userId) throw new AppError('Categoria não encontrada', 404)
        if (category.type !== 'EXPENSE' || category.isRefund || category.excludedFromTotals) {
            throw new AppError('O estorno só pode descontar de uma categoria de despesa', 400)
        }
    }

    // Virou estorno (criado ou recategorizado): procura a compra estornada pra
    // saber de qual categoria ele desconta.
    private async linkRefundIfNeeded(userId: string, categoryId: string | null | undefined) {
        if (!categoryId || !this.refundService) return
        try {
            const category = await this.categoryRepository.findById(categoryId)
            if ((category as any)?.isRefund) await this.refundService.linkRefunds(userId)
        } catch (error: any) {
            console.error('[refund] falha ao ligar estorno à compra:', error?.message ?? error)
        }
    }

    // Compras no crédito (cartão só-crédito, ou combinado com o lado crédito
    // explicitamente escolhido) são atribuídas à fatura correta já na criação —
    // ajustável depois via "mover para fatura seguinte/anterior".
    private async resolveInvoiceId(data: CreateTransactionDTO): Promise<string | undefined> {
        if (!data.cardId || data.type !== 'EXPENSE') return undefined

        const card = await this.cardRepository.findById(data.cardId)
        if (!card || !card.hasCredit) return undefined
        if (card.hasDebit && data.paymentMethod !== 'CREDIT') return undefined

        return this.invoiceService.resolveInvoiceIdForDate(data.cardId, new Date(data.date))
    }

    async create(userId: string, data: CreateTransactionDTO): Promise<TransactionWithDetails> {
        await this.assertOwnedRefs([userId], data)
        await this.assertRefundTarget(userId, data.refundCategoryId)
        const invoiceId = await this.resolveInvoiceId(data)

        // Sem categoria (registro rápido, importação, fila da Pluggy): aplica
        // sozinha só a sugestão de confiança alta — regra do comerciante ou a
        // mesma descrição já classificada antes. O resto continua na caixa de
        // entrada. categorizedBy = a fonte, pro front mostrar "automático" e
        // permitir desfazer (PUT { categoryId: null }).
        let auto: { categoryId: string; categorizedBy: CategorizedBy } | null = null
        if (!data.categoryId && this.categorizationService) {
            auto = await this.categorizationService.autoCategorize(userId, {
                description: data.originalDescription || data.description,
                type: data.type,
                amount: data.amount,
            })
        }

        const prepared = auto ? { ...data, categoryId: auto.categoryId, categorizedBy: auto.categorizedBy } : data
        const created = await this.transactionRepository.create({ ...withDerivedFields(prepared), userId, invoiceId })
        await this.linkRefundIfNeeded(userId, prepared.categoryId)
        return created
    }

    // Se `userId` for a conta do casal, agrega às próprias transações dela as
    // transações marcadas "isCasal" das contas pessoais dos dois parceiros —
    // cobre o caso de não haver cartão/conta conjunta para tudo que é do casal.
    private async getPersonalSiblingIds(userId: string): Promise<string[] | null> {
        const user = await this.userRepository.findById(userId)
        if (!user || user.accountType !== 'COUPLE' || !user.familyId) return null

        const family = await this.familyRepository.findFamilyById(user.familyId)
        if (!family) return null

        return family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
    }

    // `month` (YYYY-MM) segue o "mês" financeiro da conta: com início em
    // outro dia que não o 1º, vira o recorte explícito do período (ver
    // src/utils/plan-period.ts) — senão continua o mês calendário de sempre.
    private async resolveMonthFilter(userId: string, filters: TransactionFiltersDTO): Promise<TransactionFiltersDTO & { dateFrom?: Date; dateTo?: Date }> {
        if (!filters.month || !this.settingRepository) return filters
        const [year, month] = filters.month.split('-').map(Number)
        if (!year || !month) return filters
        const settings = await this.settingRepository.findByUserId(userId)
        const monthStartDay = normalizeMonthStartDay(settings?.monthStartDay)
        if (monthStartDay === 1) return filters
        const period = getPlanPeriod(year, month, monthStartDay)
        return { ...filters, dateFrom: period.start, dateTo: period.end }
    }

    async findAll(userId: string, filters: TransactionFiltersDTO): Promise<TransactionWithDetails[] | Transaction[]> {
        const { compact, ...rest } = filters
        const resolved = await this.resolveMonthFilter(userId, rest)
        const personalIds = await this.getPersonalSiblingIds(userId)
        if (personalIds) {
            return compact
                ? this.transactionRepository.findAllForCoupleCompact(userId, personalIds, resolved)
                : this.transactionRepository.findAllForCouple(userId, personalIds, resolved)
        }
        return compact
            ? this.transactionRepository.findAllCompact({ userId, ...resolved })
            : this.transactionRepository.findAll({ userId, ...resolved })
    }

    async findById(userId: string, id: string): Promise<TransactionWithDetails> {
        const transaction = await this.transactionRepository.findById(id)
        if (!transaction) throw new AppError('Transação não encontrada', 404)
        if (transaction.userId === userId) return transaction

        // A conta do casal pode editar (ex: desmarcar isCasal) uma transação de um
        // parceiro pessoal, mas só a que já está agregada na visão do casal — o
        // mesmo relacionamento usado em findAllForCouple. Evita expor as demais
        // transações pessoais (essas continuam só leitura, via findAll normal).
        const personalIds = await this.getPersonalSiblingIds(userId)
        if (personalIds?.includes(transaction.userId) && transaction.isCasal) {
            return transaction
        }

        throw new AppError('Transação não encontrada', 404)
    }

    async update(
        userId: string,
        id: string,
        data: Partial<CreateTransactionDTO>,
    ): Promise<TransactionWithDetails & { ruleSuggestion?: RuleSuggestion; ruleConflict?: RuleConflict }> {
        const current = await this.findById(userId, id)
        await this.assertOwnedRefs([userId, current.userId], data)
        await this.assertRefundTarget(userId, data.refundCategoryId)

        // Só recalcula a fatura se a data, o cartão ou o lado crédito/débito
        // mudaram — senão preserva o que já estava (inclusive um "mover para
        // fatura seguinte/anterior" manual).
        let invoiceId: string | undefined | null
        if (data.date !== undefined || data.cardId !== undefined || data.paymentMethod !== undefined) {
            invoiceId = await this.resolveInvoiceId({
                type: data.type ?? current.type,
                cardId: data.cardId !== undefined ? data.cardId : (current.cardId ?? undefined),
                paymentMethod: data.paymentMethod !== undefined ? data.paymentMethod : (current.paymentMethod ?? undefined),
                date: data.date ?? current.date,
            } as CreateTransactionDTO) ?? null
        }

        // Trocar a categoria (inclusive tirar) redefine a origem dela; mexer na
        // descrição que serve de base pro merchantKey recalcula a chave.
        const { categorizedBy, ...rest } = data
        const derived: { categorizedBy?: CategorizedBy | null; categorizedAt?: Date | null; merchantKey?: string | null } = {}
        if (data.categoryId !== undefined) {
            derived.categorizedBy = data.categoryId ? (categorizedBy ?? 'MANUAL') : null
            derived.categorizedAt = data.categoryId ? new Date() : null
        }
        if (data.originalDescription !== undefined || (data.description !== undefined && !current.originalDescription)) {
            derived.merchantKey = normalizeMerchantKey(
                data.originalDescription || current.originalDescription || data.description || current.description,
            )
        }

        const updateData = { ...rest, ...derived }
        // Saiu do Estorno pra outra categoria: o destino do estorno não vale mais.
        if (data.refundCategoryId === undefined && data.categoryId !== undefined && data.categoryId !== current.categoryId && (current as any).refundCategoryId) {
            (updateData as any).refundCategoryId = null
        }
        const updated = await this.transactionRepository.update(id, invoiceId !== undefined ? { ...updateData, invoiceId } : updateData)
        if (data.categoryId !== undefined && data.categoryId !== current.categoryId) await this.linkRefundIfNeeded(userId, data.categoryId)

        // Aprendizado: trocou a categoria na mão.
        const categoryChanged = data.categoryId !== undefined && data.categoryId !== current.categoryId
        if (!categoryChanged || !data.categoryId || derived.categorizedBy !== 'MANUAL' || !this.categorizationService) return updated

        // Estava numa regra → pergunta se atualiza a regra (em vez de sugerir outra).
        if (current.categorizedBy === 'RULE') {
            const ruleConflict = await this.categorizationService.ruleConflictFor(userId, {
                merchantKey: current.merchantKey,
                amount: Number(current.amount),
                categoryId: current.categoryId,
                type: current.type,
            })
            if (ruleConflict) return { ...updated, ruleConflict }
        }

        const ruleSuggestion = await this.categorizationService.ruleSuggestionFor(
            userId,
            updated.merchantKey ?? current.merchantKey,
            data.categoryId,
            updated.description,
        )
        return ruleSuggestion ? { ...updated, ruleSuggestion } : updated
    }

    async delete(userId: string, id: string): Promise<void> {
        const transaction = await this.findById(userId, id)
        await this.transactionRepository.delete(id)
        // Veio do banco: apagado de propósito, o próximo sync não traz de volta.
        if (transaction.externalId) await this.transactionRepository.ignoreExternalIds(transaction.userId, [transaction.externalId])
    }

    async deleteAll(userId: string): Promise<{ deletedCount: number }> {
        const result = await this.transactionRepository.deleteAllByUserId(userId)
        return { deletedCount: result.count }
    }

    async markAsPaid(userId: string, transactionId: string, cardId?: string, confirmDate?: string, paidByUserId?: string): Promise<TransactionWithDetails> {
        const transaction = await this.findById(userId, transactionId)
        if (transaction.status === 'PAID') {
            throw new AppError('Transação já está paga', 400)
        }
        await this.assertOwnedRefs([userId, transaction.userId], { cardId })

        const updateData: any = { status: 'PAID' }
        // Despesa do casal paga pela conta do casal: registra qual dos dois
        // pagou (entra no acerto do mês). Só o dono ou um membro da família.
        if (paidByUserId) {
            const personalIds = (await this.getPersonalSiblingIds(userId)) ?? []
            if (paidByUserId !== transaction.userId && !personalIds.includes(paidByUserId)) {
                throw new AppError('Quem pagou precisa ser um dos dois do casal', 400)
            }
            updateData.paidByUserId = paidByUserId
        }
        if (cardId) updateData.cardId = cardId
        if (confirmDate) updateData.date = new Date(confirmDate)

        return this.transactionRepository.update(transactionId, updateData)
    }

    async cancel(userId: string, transactionId: string): Promise<TransactionWithDetails> {
        const transaction = await this.findById(userId, transactionId)
        if (transaction.status === 'CANCELLED') {
            throw new AppError('Transação já está cancelada', 400)
        }

        return this.transactionRepository.update(transactionId, { status: 'CANCELLED' })
    }

    async cancelRecurrence(userId: string, transactionId: string): Promise<{ cancelledCount: number }> {
        const transaction = await this.findById(userId, transactionId)

        if (transaction.recurrence === 'NONE' && !transaction.parentId) {
            throw new AppError('Esta transação não faz parte de uma recorrência', 400)
        }

        const headId = transaction.parentId ?? transaction.id
        const result = await this.transactionRepository.cancelSeriesFrom(userId, headId, transaction.date)

        return { cancelledCount: result.count }
    }

    async payFullInvoice(userId: string, cardId: string, month: string): Promise<{ paidCount: number }> {
        const [year, monthNum] = month.split('-').map(Number)
        const startDate = new Date(year, monthNum - 1, 1)
        const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999)

        const transactions = await this.transactionRepository.findAll({
            userId,
            cardId,
            status: 'PENDING',
        })

        const monthTransactions = transactions.filter((t: any) => {
            const tDate = new Date(t.date).getTime()
            return tDate >= startDate.getTime() && tDate <= endDate.getTime()
        })

        if (monthTransactions.length === 0) {
            throw new AppError('Nenhuma transação pendente encontrada para esta fatura', 400)
        }

        const ids = monthTransactions.map((t: any) => t.id)
        await this.transactionRepository.updateMany(ids, { status: 'PAID' })

        return { paidCount: ids.length }
    }

    async payPartialInvoice(userId: string, cardId: string, month: string, amount: number): Promise<{ paidCount: number }> {
        if (amount <= 0) throw new AppError('Valor deve ser maior que zero', 400)

        const [year, monthNum] = month.split('-').map(Number)
        const startDate = new Date(year, monthNum - 1, 1)
        const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999)

        const transactions = await this.transactionRepository.findAll({
            userId,
            cardId,
            status: 'PENDING',
        })

        const monthTransactions = transactions
            .filter((t: any) => {
                const tDate = new Date(t.date).getTime()
                return tDate >= startDate.getTime() && tDate <= endDate.getTime()
            })
            .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())

        const totalPending = monthTransactions.reduce((sum: number, t: any) => sum + Number(t.amount), 0)
        if (amount > totalPending) {
            throw new AppError('Valor excede o total pendente da fatura', 400)
        }

        let remaining = amount
        const transactionsToPay: string[] = []

        for (const transaction of monthTransactions) {
            const tAmount = Number(transaction.amount)
            if (remaining >= tAmount) {
                transactionsToPay.push(transaction.id)
                remaining -= tAmount
            } else {
                break
            }
        }

        if (transactionsToPay.length > 0) {
            await this.transactionRepository.updateMany(transactionsToPay, { status: 'PAID' })
        }

        return { paidCount: transactionsToPay.length }
    }

    async getPendingVisible(userId: string, creditCardIds: string[]): Promise<TransactionWithDetails[]> {
        const pending = await this.transactionRepository.findPendingByUserId(userId)

        // Exclui transações de cartão de crédito das pendências visíveis
        const filtered = pending.filter((t: any) => {
            if (t.cardId && creditCardIds.includes(t.cardId)) return false
            return true
        })

        // Agrupa recorrentes/parcelas — mostra apenas a mais antiga
        const grouped = new Map<string, any>()
        const singles: any[] = []

        filtered.forEach((t: any) => {
            const isRecurring = t.recurrence && t.recurrence !== 'NONE'
            const isInstallment = (t as any).installments && (t as any).installments > 1

            if (!isRecurring && !isInstallment) {
                singles.push(t)
                return
            }

            const groupId = (t as any).parentId || t.description
            const existing = grouped.get(groupId)

            if (!existing || new Date(t.date) < new Date(existing.date)) {
                grouped.set(groupId, t)
            }
        })

        return [...singles, ...Array.from(grouped.values())].sort(
            (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        )
    }

    async transfer(userId: string, fromCardId: string, toCardId: string, amount: number, description?: string): Promise<{ success: boolean }> {
        if (fromCardId === toCardId) throw new AppError('Selecione contas diferentes', 400)
        if (amount <= 0) throw new AppError('Valor deve ser maior que zero', 400)
        await this.assertOwnedRefs([userId], { cardId: fromCardId })
        await this.assertOwnedRefs([userId], { cardId: toCardId })

        // Expense transaction (money leaving)
        await this.transactionRepository.create(withDerivedFields({
            userId,
            description: description || 'Transferência entre contas',
            amount,
            type: 'EXPENSE',
            status: 'PAID',
            date: new Date(),
            categoryId: 'transfer_expense',
            cardId: fromCardId,
            recurrence: 'NONE',
        } as any, 'RULE'))

        // Income transaction (money entering)
        await this.transactionRepository.create(withDerivedFields({
            userId,
            description: description || 'Transferência entre contas',
            amount,
            type: 'INCOME',
            status: 'PAID',
            date: new Date(),
            categoryId: 'transfer_income',
            cardId: toCardId,
            recurrence: 'NONE',
        } as any, 'RULE'))

        return { success: true }
    }

    private async ensureSystemCategory(userId: string, name: string, type: 'INCOME' | 'EXPENSE', color: string, icon: string): Promise<string> {
        const categories = await this.categoryRepository.findAll(userId)
        const existing = categories.find((c) => c.name === name && c.type === type)
        if (existing) return existing.id

        const created = await this.categoryRepository.create({ userId, name, color, type, icon })
        return created.id
    }

    // Transferência de uma conta débito minha para uma conta débito de um parceiro
    // pessoal da mesma família (ex: mandar dinheiro pro cartão do cônjuge). Cria um
    // lançamento de despesa na minha conta e um de receita na conta do parceiro.
    //
    // Usa uma categoria PRÓPRIA ("Transferência Familiar"), diferente da
    // "Transferência" comum entre contas do mesmo dono — aquela é ignorada de
    // propósito nos totais de receita/despesa/saldo (isInternalTransfer), já que
    // é só o mesmo dinheiro mudando de bolso. Aqui não: dinheiro sai de verdade
    // do saldo de quem manda e entra no saldo de quem recebe, então precisa
    // contar como despesa/receita real dos dois lados.
    async transferToFamilyMember(userId: string, dto: TransferToFamilyMemberDTO): Promise<{ success: boolean }> {
        if (dto.amount <= 0) throw new AppError('Valor deve ser maior que zero', 400)

        const user = await this.userRepository.findById(userId)
        if (!user || !user.familyId) throw new AppError('Você precisa estar em uma família para transferir para outra conta', 400)

        if (dto.toMemberId === userId) throw new AppError('Selecione um parceiro diferente de você', 400)

        const targetMember = await this.userRepository.findById(dto.toMemberId)
        if (!targetMember || targetMember.familyId !== user.familyId || targetMember.accountType !== 'PERSONAL') {
            throw new AppError('Destinatário inválido', 400)
        }

        const fromCard = await this.cardRepository.findById(dto.fromCardId)
        if (!fromCard || fromCard.userId !== userId || !fromCard.hasDebit) {
            throw new AppError('Conta de origem inválida — selecione uma conta débito sua', 400)
        }

        const toCard = await this.cardRepository.findById(dto.toCardId)
        if (!toCard || toCard.userId !== dto.toMemberId || !toCard.hasDebit) {
            throw new AppError('Conta de destino inválida — selecione uma conta débito do parceiro', 400)
        }

        const expenseCategoryId = await this.ensureSystemCategory(userId, 'Transferência Familiar', 'EXPENSE', '#3b82f6', 'UsersThree')
        const incomeCategoryId = await this.ensureSystemCategory(dto.toMemberId, 'Transferência Familiar', 'INCOME', '#3b82f6', 'UsersThree')

        await this.transactionRepository.create(withDerivedFields({
            userId,
            description: dto.description || `Transferência para ${targetMember.name || 'parceiro'}`,
            amount: dto.amount,
            type: 'EXPENSE',
            status: 'PAID',
            date: new Date(),
            categoryId: expenseCategoryId,
            cardId: dto.fromCardId,
            recurrence: 'NONE',
        } as any, 'RULE'))

        await this.transactionRepository.create(withDerivedFields({
            userId: dto.toMemberId,
            description: dto.description || `Transferência de ${user.name || 'parceiro'}`,
            amount: dto.amount,
            type: 'INCOME',
            status: 'PAID',
            date: new Date(),
            categoryId: incomeCategoryId,
            cardId: dto.toCardId,
            recurrence: 'NONE',
        } as any, 'RULE'))

        return { success: true }
    }

    // Cria só a ponta do parceiro de uma transferência familiar cuja outra
    // ponta já existe (ex: linha de um extrato importado marcada como
    // "Transferência" com destino a conta de um familiar) — evita duplicar a
    // ponta já criada, que transferToFamilyMember criaria de novo.
    async createTransactionForFamilyMember(userId: string, dto: CreateTransactionForFamilyMemberDTO): Promise<{ success: boolean }> {
        if (dto.amount <= 0) throw new AppError('Valor deve ser maior que zero', 400)

        const user = await this.userRepository.findById(userId)
        if (!user || !user.familyId) throw new AppError('Você precisa estar em uma família para transferir para outra conta', 400)

        if (dto.toMemberId === userId) throw new AppError('Selecione um parceiro diferente de você', 400)

        const targetMember = await this.userRepository.findById(dto.toMemberId)
        if (!targetMember || targetMember.familyId !== user.familyId || targetMember.accountType !== 'PERSONAL') {
            throw new AppError('Destinatário inválido', 400)
        }

        const toCard = await this.cardRepository.findById(dto.toCardId)
        if (!toCard || toCard.userId !== dto.toMemberId || !toCard.hasDebit) {
            throw new AppError('Conta de destino inválida — selecione uma conta débito do parceiro', 400)
        }

        const categoryId = await this.ensureSystemCategory(dto.toMemberId, 'Transferência Familiar', dto.type, '#3b82f6', 'UsersThree')

        await this.transactionRepository.create(withDerivedFields({
            userId: dto.toMemberId,
            description: dto.description || 'Transferência',
            amount: dto.amount,
            type: dto.type,
            status: 'PAID',
            date: new Date(dto.date),
            categoryId,
            cardId: dto.toCardId,
            recurrence: 'NONE',
        } as any, 'RULE'))

        return { success: true }
    }
}
