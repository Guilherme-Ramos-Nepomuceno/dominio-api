import { injectable, inject } from 'tsyringe'
import { IStatsRepository } from '../types/protocols/stats-repository.protocol'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { IStatsUseCase, MonthDataResponse, TotalBalanceResponse, CardInvoiceResponse, CategoryBreakdownResponse, CategoryAlertsResponse } from '../types/usecases/stats.usecase'
import { IInvoiceUseCase } from '../types/usecases/invoice.usecase'
import { TOKENS } from '../containers/constants'
import { getInvoiceMonth } from '../utils/invoice-date'

// Lançamento sem categoria (registro sem atrito, ainda na caixa de entrada)
// continua contando nos totais — pelo tipo da própria transação, já que não
// há categoria pra dizer se é receita ou despesa. Com categoria, mantém o
// critério de sempre (o tipo da categoria).
function effectiveType(t: any): 'INCOME' | 'EXPENSE' {
    return t.category?.type ?? t.type
}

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

        const byCard = await Promise.all(
            creditCards.map(async (card: any) => {
                const allTransactions = await this.statsRepository.getAllTransactionsByCard(card.userId, card.id)
                const targetInvoice = await this.invoiceService.getOrCreateInvoice(card.userId, card.id, year, month)

                const pendingTransactions = allTransactions.filter((t: any) => {
                    if (effectiveType(t) !== 'EXPENSE' || t.status !== 'PENDING') return false
                    if (card.hasDebit && t.paymentMethod !== 'CREDIT') return false
                    if (t.invoiceId) return t.invoiceId === targetInvoice.id
                    const invoice = getInvoiceMonth(new Date(t.date), card.closingDate)
                    return invoice.year === year && invoice.month === month
                })

                const total = pendingTransactions.reduce((sum: number, t: any) => sum + Number(t.amount), 0)
                return { cardId: card.id, name: card.name, bankName: card.bankName, total }
            }),
        )

        return { total: byCard.reduce((sum, c) => sum + c.total, 0), byCard: byCard.filter((c) => c.total > 0) }
    }

    async getMonthData(userId: string, year: number, month: number): Promise<MonthDataResponse> {
        const personalIds = await this.getPersonalSiblingIds(userId)
        const transactions = personalIds
            ? await this.statsRepository.getMonthlyTransactionsForCouple(userId, personalIds, year, month)
            : await this.statsRepository.getMonthlyTransactions(userId, year, month)

        const paidTransactions = transactions.filter(
            (t: any) => t.status !== 'PENDING' && t.status !== 'CANCELLED',
        )

        const transferDescriptions = ['Transferência entre contas']
        // Pagamento de fatura (sincronização Pluggy) já conta como gasto em
        // cada compra individual da fatura — contar de novo aqui duplicaria.
        const isExcludedFromTotals = (t: any) =>
            transferDescriptions.some((d: string) => t.description?.includes(d)) || !!t.category?.excludedFromTotals

        const income = paidTransactions
            .filter((t: any) => !isExcludedFromTotals(t) && effectiveType(t) === 'INCOME')
            .reduce((sum: number, t: any) => sum + Number(t.amount), 0)

        const expense = paidTransactions
            .filter((t: any) => !isExcludedFromTotals(t) && effectiveType(t) === 'EXPENSE')
            .reduce((sum: number, t: any) => sum + Number(t.amount), 0)

        const balance = income - expense
        const pendingInvoice = await this.computePendingInvoiceTotal(personalIds ?? [userId], year, month)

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
        const monthData = await this.getMonthData(userId, year, month)
        const personalIds = await this.getPersonalSiblingIds(userId)
        const totalSavings = personalIds
            ? await this.statsRepository.getSavingsTotalsForCouple(userId, personalIds)
            : await this.statsRepository.getSavingsTotals(userId)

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

        const invoices = await Promise.all(
            creditCards.map(async (card: any) => {
                const allTransactions = await this.statsRepository.getAllTransactionsByCard(userId, card.id)
                const targetInvoice = await this.invoiceService.getOrCreateInvoice(userId, card.id, year, month)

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
        const personalIds = await this.getPersonalSiblingIds(userId)
        const transactions = personalIds
            ? await this.statsRepository.getMonthlyTransactionsForCouple(userId, personalIds, year, month)
            : await this.statsRepository.getMonthlyTransactions(userId, year, month)
        const settings = await this.settingRepository.findByUserId(userId)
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
