import { Transaction, Card, SavingsGoal } from '@prisma/client'
import { TransactionWithDetails } from './transaction-repository.protocol'

export interface IStatsRepository {
    // Lançamentos com data dentro do período (inclusivo), com categoria e cartão.
    getTransactionsInPeriod(userId: string, start: Date, end: Date): Promise<TransactionWithDetails[]>
    // Conta do casal: os próprios + os "isCasal" das contas pessoais da família.
    getTransactionsInPeriodForCouple(coupleUserId: string, personalUserIds: string[], start: Date, end: Date): Promise<TransactionWithDetails[]>
    getAllTransactionsByCard(userId: string, cardId: string): Promise<Transaction[]>
    getCardsByUserId(userId: string): Promise<(Card & { savings: SavingsGoal[] })[]>
    getSavingsTotals(userId: string): Promise<number>
    getSavingsTotalsForCouple(coupleUserId: string, personalUserIds: string[]): Promise<number>
    getAccountBalance(userId: string, cardId: string): Promise<number>
    // Quando cada lançamento (não cancelado) foi CRIADO desde `since` — mesmo
    // escopo de getTransactionsInPeriod(ForCouple) (personalUserIds = casal).
    getTransactionCreatedAtSince(userId: string, personalUserIds: string[] | null, since: Date): Promise<Date[]>
    // Caixa de entrada: sem categoria (mesmo filtro do inbox) e categorizados desde `since`.
    countUncategorized(userId: string): Promise<number>
    countCategorizedSince(userId: string, since: Date): Promise<number>
}
