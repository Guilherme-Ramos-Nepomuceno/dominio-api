import { injectable, inject } from 'tsyringe'
import { IStatsRepository, TransactionWithCategory } from '../types/protocols/stats-repository.protocol'
import { Invoice } from '@prisma/client'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { IStatsUseCase, MonthDataResponse, TotalBalanceResponse, CardInvoiceResponse, CategoryBreakdownResponse, CategoryAlertsResponse } from '../types/usecases/stats.usecase'
import { IInvoiceUseCase } from '../types/usecases/invoice.usecase'
import { TOKENS } from '../containers/constants'
import { getInvoiceMonth } from '../utils/invoice-date'
import { getPlanPeriod, PlanPeriod } from '../utils/plan-period'
import { effectiveType, isExcludedFromTotals, asSpending } from '../utils/expense-classification'

export const UNCATEGORIZED_LABEL = 'Sem categoria'
const UNCATEGORIZED_COLOR = '#9ca3af'

@injectable()
export class StatsService implements IStatsUseCase {
    constructor(
        @inject(TOKENS.StatsRepository)
        private statsRepository: IStatsRepository,
        @inject(TOKENS.SettingRepository)
        private settingRepository: ISettingRepository,
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository)
        private familyRepository: IFamilyRepository,
        @inject(TOKENS.InvoiceService)
        private invoiceService: IInvoiceUseCase,
    ) { }

    // Ver comentário equivalente em transaction.service.ts. Sem isso, os totais da
    // própria conta do casal (getMonthData/getTotalBalance) ficavam sem as
    // transações/reservas "isCasal" dos parceiros pessoais — diferente da lista de
    // transações, que já agrega isso via findAllForCouple.
    private async getPersonalSiblingIds(userId: string): Promise<string[] | null> {
        const user = await this.userRepository.findById(userId)
        if (!user || user.accountType !== 'COUPLE' || !user.familyId) return null

        const family = await this.familyRepository.findFamilyById(user.familyId)
        if (!family) return null

        return family.users.filter((u) => u.accountType === 'PERSONAL').map((u) => u.id)
    }

    // "Mês" financeiro da conta (Setting.monthStartDay) — com início no dia 1
    // é o mês calendário de sempre. Faturas de cartão NÃO usam isso: seguem o
    // ciclo do cartão (fechamento/vencimento).
    private async resolvePeriod(userId: string, year: number, month: number, settings?: { monthStartDay?: number | null } | null): Promise<PlanPeriod> {
        const resolved = settings !== undefined ? settings : await this.settingRepository.findByUserId(userId)
        return getPlanPeriod(year, month, resolved?.monthStartDay ?? 1)
    }

    // `personalIds` pode vir pronto (getTotalBalance já resolveu) — evita buscar
    // usuário e família duas vezes na mesma requisição.
    private async getPeriodTransactions(
        userId: string,
        year: number,
        month: number,
        settings?: { monthStartDay?: number | null } | null,
        knownPersonalIds?: string[] | null,
    ) {
        // Período e "irmãos" do casal são independentes: em paralelo, uma ida ao
        // banco a menos no caminho crítico.
        const [period, personalIds] = await Promise.all([
            this.resolvePeriod(userId, year, month, settings),
            knownPersonalIds !== undefined ? knownPersonalIds : this.getPersonalSiblingIds(userId),
        ])
        const transactions = personalIds
            ? await this.statsRepository.getTransactionsInPeriodForCouple(userId, personalIds, period.start, period.end)
            : await this.statsRepository.getTransactionsInPeriod(userId, period.start, period.end)
        // Estorno vira gasto negativo na categoria da compra (asSpending): reduz
        // a despesa do mês e o gasto da categoria em vez de contar como receita.
        return { transactions: transactions.map(asSpending), personalIds }
    }

    // Soma, por cartão de crédito, o que ainda está pendente na fatura desse
    // mês — mesmo critério de atribuição de fatura que `getCardInvoices` já
    // usa (invoiceId quando existe, senão o dia de fechamento do cartão).
    // Extraído aqui pra `getMonthData` poder mostrar esse total junto do
    // saldo do mês, sem duplicar a lógica.
    private async computePendingInvoiceTotal(
        userIds: string[],
        year: number,
        month: number,
    ): Promise<{ total: number; byCard: Array<{ cardId: string; name: string; bankName: string; total: number }> }> {
        const cardsPerUser = await Promise.all(userIds.map((id) => this.statsRepository.getCardsByUserId(id)))
        const creditCards = cardsPerUser.flat().filter((c: any) => c.hasCredit)
        const { invoiceByCard, transactionsByCard } = await this.loadInvoiceCandidates(creditCards, year, month)

        const byCard = creditCards.map((card: any) => {
            const targetInvoice = invoiceByCard.get(card.id)!
            const pendingTransactions = (transactionsByCard.get(card.id) ?? []).filter((t: any) => {
                if (effectiveType(t) !== 'EXPENSE' || t.status !== 'PENDING') return false
                if (card.hasDebit && t.paymentMethod !== 'CREDIT') return false
                if (t.invoiceId) return t.invoiceId === targetInvoice.id
                const invoice = getInvoiceMonth(new Date(t.date), card.closingDate)
                return invoice.year === year && invoice.month === month
            })

            const total = pendingTransactions.reduce((sum: number, t: any) => sum + Number(t.amount), 0)
            return { cardId: card.id, name: card.name, bankName: card.bankName, total }
        })

        return { total: byCard.reduce((sum, c) => sum + c.total, 0), byCard: byCard.filter((c) => c.total > 0) }
    }

    // Fatura do mês de cada cartão + os lançamentos que podem cair nela, em 2-3
    // consultas pra todos os cartões (antes: o histórico inteiro de cada cartão
    // e a fatura buscada cartão a cartão). Sem fatura atribuída, a compra cai
    // no mês dela ou no seguinte (dia de fechamento), então só o mês anterior e
    // o próprio mês entram na janela — com 1 dia de folga de cada lado. O
    // filtro exato continua sendo feito por quem chama, cartão a cartão.
    private async loadInvoiceCandidates(cards: Array<{ id: string; userId: string; bankName: string; closingDate: number | null; dueDate: number | null }>, year: number, month: number) {
        if (cards.length === 0) return { invoiceByCard: new Map<string, Invoice>(), transactionsByCard: new Map<string, TransactionWithCategory[]>() }
        const invoiceByCard = await this.invoiceService.getOrCreateInvoicesForCards(cards, year, month)

        const scopes = new Map<string, string[]>()
        for (const card of cards) scopes.set(card.userId, [...(scopes.get(card.userId) ?? []), card.id])

        const windowStart = new Date(year, month - 2, 0)
        const windowEnd = new Date(year, month, 2)
        const transactions = await this.statsRepository.getCardTransactionsForInvoices(
            Array.from(scopes, ([userId, cardIds]) => ({ userId, cardIds })),
            Array.from(invoiceByCard.values(), (invoice) => invoice.id),
            windowStart,
            windowEnd,
        )

        const transactionsByCard = new Map<string, typeof transactions>()
        for (const t of transactions) {
            if (!t.cardId) continue
            transactionsByCard.set(t.cardId, [...(transactionsByCard.get(t.cardId) ?? []), t])
        }
        return { invoiceByCard, transactionsByCard }
    }

    async getMonthData(userId: string, year: number, month: number, knownPersonalIds?: string[] | null): Promise<MonthDataResponse> {
        const personalIds = knownPersonalIds !== undefined ? knownPersonalIds : await this.getPersonalSiblingIds(userId)

        // As transações do período e o pendente das faturas não dependem uma da
        // outra — busca as duas ao mesmo tempo.
        const [{ transactions }, pendingInvoice] = await Promise.all([
            this.getPeriodTransactions(userId, year, month, undefined, personalIds),
            this.computePendingInvoiceTotal(personalIds ?? [userId], year, month),
        ])

        const paidTransactions = transactions.filter(
            (t: any) => t.status !== 'PENDING' && t.status !== 'CANCELLED',
        )

        // Pagamento de fatura (sincronização Pluggy) já conta como gasto em
        // cada compra individual da fatura — contar de novo aqui duplicaria
        // (isExcludedFromTotals, em utils/expense-classification).
        const income = paidTransactions
            .filter((t: any) => !isExcludedFromTotals(t) && effectiveType(t) === 'INCOME')
            .reduce((sum: number, t: any) => sum + Number(t.amount), 0)

        const expense = paidTransactions
            .filter((t: any) => !isExcludedFromTotals(t) && effectiveType(t) === 'EXPENSE')
            .reduce((sum: number, t: any) => sum + Number(t.amount), 0)

        const balance = income - expense

        // Pendente fora da fatura de crédito: qualquer despesa pendente que
        // NÃO seja o lado crédito de um cartão (já contada em
        // pendingInvoiceTotal) — cobre tanto quem não tem cartão nenhum
        // (boleto/aluguel/PIX) quanto parcela pendente lançada no débito
        // (cartão só-débito, ou lado débito de um cartão combinado). Ao
        // contrário da fatura, não agrupa por mês de fechamento — usa a
        // própria data da parcela, já que débito não tem ciclo de fatura.
        // Já veio no MESMO fetch de `transactions`, não precisa de outra
        // consulta. Só despesa — receita pendente é conceito diferente,
        // já coberto em outro lugar do app.
        const isCreditSideExpense = (t: any) => {
            if (!t.card?.hasCredit) return false
            if (t.card.hasDebit) return t.paymentMethod === 'CREDIT'
            return true
        }
        const cardlessPending = transactions
            .filter((t: any) => t.status === 'PENDING' && effectiveType(t) === 'EXPENSE' && !isCreditSideExpense(t))
            .map((t: any) => ({
                id: t.id,
                description: t.description,
                amount: Number(t.amount),
                date: t.date.toISOString(),
                categoryName: t.category?.name ?? UNCATEGORIZED_LABEL,
                installments: t.installments,
                currentInstallment: t.currentInstallment,
                recurrence: t.recurrence,
            }))
        const cardlessPendingTotal = cardlessPending.reduce((sum, t) => sum + t.amount, 0)

        return {
            month: `${year}-${String(month).padStart(2, '0')}`,
            income,
            expense,
            balance,
            transactionCount: paidTransactions.length,
            pendingInvoiceTotal: pendingInvoice.total,
            pendingInvoiceByCard: pendingInvoice.byCard,
            cardlessPendingTotal,
            cardlessPending,
        }
    }

    async getTotalBalance(userId: string, year: number, month: number): Promise<TotalBalanceResponse> {
        // Resolve o casal uma vez só e reaproveita no mês e nas reservas.
        const personalIds = await this.getPersonalSiblingIds(userId)
        const [monthData, totalSavings] = await Promise.all([
            this.getMonthData(userId, year, month, personalIds),
            personalIds
                ? this.statsRepository.getSavingsTotalsForCouple(userId, personalIds)
                : this.statsRepository.getSavingsTotals(userId),
        ])

        return {
            checkingBalance: monthData.balance,
            totalBalance: monthData.balance + totalSavings,
            totalSavings,
            income: monthData.income,
            expense: monthData.expense,
        }
    }

    async getCardInvoices(userId: string, year: number, month: number): Promise<CardInvoiceResponse[]> {
        const cards = await this.statsRepository.getCardsByUserId(userId)
        const creditCards = cards.filter((c: any) => c.hasCredit)

        const { invoiceByCard, transactionsByCard } = await this.loadInvoiceCandidates(creditCards, year, month)

        const invoices = await Promise.all(
            creditCards.map(async (card: any) => {
                const allTransactions = transactionsByCard.get(card.id) ?? []
                const targetInvoice = invoiceByCard.get(card.id)!

                // Num cartão combinado (crédito + débito), só a transação marcada
                // explicitamente como CREDIT entra na fatura — a de débito é conta
                // corrente normal. Num cartão só-crédito, tudo conta (inclusive
                // lançamentos antigos sem paymentMethod, de antes dessa distinção existir).
                const expenseTransactions = allTransactions.filter(
                    (t: any) =>
                        effectiveType(t) === 'EXPENSE' &&
                        t.status !== 'CANCELLED' &&
                        (!card.hasDebit || t.paymentMethod === 'CREDIT'),
                )

                // Cada parcela já é sua própria transação, com data e valor corretos
                // (o frontend já cria uma linha por parcela ao lançar) — não precisa
                // (e não deve) recalcular mês/valor aqui, só filtrar pela fatura em
                // que ela cai. Transações novas já têm invoiceId atribuído na criação
                // (respeita edição manual da fatura, ou "mover para fatura seguinte/
                // anterior"); lançamentos antigos sem invoiceId caem no cálculo pelo
                // dia de fechamento do cartão, como antes.
                const monthTransactions: any[] = expenseTransactions
                    .filter((t: any) => {
                        if (t.invoiceId) return t.invoiceId === targetInvoice.id
                        const invoice = getInvoiceMonth(new Date(t.date), card.closingDate)
                        return invoice.year === year && invoice.month === month
                    })
                    .map((t: any) => ({ ...t, amount: Number(t.amount) }))

                const total = monthTransactions.reduce((sum: number, t: any) => sum + t.amount, 0)
                const pendingTransactions = monthTransactions.filter((t: any) => t.status === 'PENDING')
                const totalPending = pendingTransactions.reduce((sum: number, t: any) => sum + t.amount, 0)

                return {
                    card: {
                        id: card.id,
                        name: card.name,
                        bankName: card.bankName,
                        lastDigits: (card as any).lastDigits,
                        color: card.color,
                        limit: card.limit ? Number(card.limit) : null,
                        dueDate: (card as any).dueDate,
                    },
                    transactions: monthTransactions.sort(
                        (a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime(),
                    ),
                    total,
                    totalPending,
                    pendingCount: pendingTransactions.length,
                }
            }),
        )

        return invoices
    }

    async getCategoryBreakdown(userId: string, year: number, month: number): Promise<CategoryBreakdownResponse> {
        const settings = await this.settingRepository.findByUserId(userId)
        const { transactions } = await this.getPeriodTransactions(userId, year, month, settings)
        const spendingGoal = settings ? Number(settings.spendingGoal) : 0

        const paidTransactions = transactions.filter(
            (t: any) => t.status !== 'PENDING' && t.status !== 'CANCELLED' && !t.category?.excludedFromTotals,
        )

        // Sem categoria vira um bucket próprio por tipo (categoryId null) — uma
        // receita e uma despesa sem categoria não podem somar juntas.
        const categoryMap = new Map<string, { categoryId: string | null; name: string; color: string; type: string; total: number; count: number }>()

        paidTransactions.forEach((t: any) => {
            const key = t.categoryId ?? `__uncategorized__:${t.type}`
            const existing = categoryMap.get(key)
            const amount = Number(t.amount)

            if (existing) {
                existing.total += amount
                existing.count += 1
            } else {
                categoryMap.set(key, {
                    categoryId: t.categoryId ?? null,
                    name: t.category?.name ?? UNCATEGORIZED_LABEL,
                    color: t.category?.color ?? UNCATEGORIZED_COLOR,
                    type: effectiveType(t),
                    total: amount,
                    count: 1,
                })
            }
        })

        const categories = Array.from(categoryMap.values())

        return { categories, spendingGoal }
    }

    async getCategoryAlerts(userId: string, year: number, month: number): Promise<CategoryAlertsResponse> {
        const { categories, spendingGoal } = await this.getCategoryBreakdown(userId, year, month)

        const expenseCategories = categories.filter((c: any) => c.type === 'EXPENSE')
        const totalExpenses = expenseCategories.reduce((sum: number, c: any) => sum + c.total, 0)

        // TODO: Quando categoryGoals for implementado no Setting, comparar com metas por categoria
        // Por enquanto retorna categorias com maior gasto
        const alerts = expenseCategories
            .sort((a: any, b: any) => b.total - a.total)
            .map((c: any) => ({
                ...c,
                percentageOfTotal: totalExpenses > 0 ? (c.total / totalExpenses) * 100 : 0,
            }))

        return {
            alerts,
            totalExpenses,
            spendingGoal,
            overBudget: spendingGoal > 0 && totalExpenses > spendingGoal,
        }
    }
}
