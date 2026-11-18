import { Transaction, Card, SavingsGoal, Category } from '@prisma/client'
import { TransactionWithDetails } from './transaction-repository.protocol'

// Cartões de um dono: os lançamentos são buscados por (userId, cardId), como
// sempre foi — no casal, cada parceiro com os próprios cartões.
export interface CardScope {
    userId: string
    cardIds: string[]
}

export type TransactionWithCategory = Transaction & { category: Category | null }

export interface IStatsRepository {
    // Lançamentos com data dentro do período (inclusivo), com categoria e cartão.
    getTransactionsInPeriod(userId: string, start: Date, end: Date): Promise<TransactionWithDetails[]>
    // Conta do casal: os próprios + os "isCasal" das contas pessoais da família.
    getTransactionsInPeriodForCouple(coupleUserId: string, personalUserIds: string[], start: Date, end: Date): Promise<TransactionWithDetails[]>
    // Candidatos às faturas `invoiceIds`: os já ligados a uma delas + os sem
    // fatura com data em [windowStart, windowEnd). Quem chama filtra por cartão.
    getCardTransactionsForInvoices(scopes: CardScope[], invoiceIds: string[], windowStart: Date, windowEnd: Date): Promise<TransactionWithCategory[]>
    // Por cartão: soma das despesas pendentes / saldo pago (receita − despesa).
    sumPendingExpenseByCards(userId: string, cardIds: string[]): Promise<Map<string, number>>
    getAccountBalances(userId: string, cardIds: string[]): Promise<Map<string, number>>
    getCardsByUserId(userId: string): Promise<(Card & { savings: SavingsGoal[] })[]>
    getSavingsTotals(userId: string): Promise<number>
    getSavingsTotalsForCouple(coupleUserId: string, personalUserIds: string[]): Promise<number>
    // Quando cada lançamento (não cancelado) foi CRIADO desde `since` — mesmo
    // escopo de getTransactionsInPeriod(ForCouple) (personalUserIds = casal).
    getTransactionCreatedAtSince(userId: string, personalUserIds: string[] | null, since: Date): Promise<Date[]>
    // Caixa de entrada: sem categoria (mesmo filtro do inbox) e categorizados desde `since`.
    countUncategorized(userId: string): Promise<number>
    countCategorizedSince(userId: string, since: Date): Promise<number>
}
