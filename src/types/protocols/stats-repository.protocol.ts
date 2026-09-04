import { Transaction, Card, SavingsGoal } from '@prisma/client'
import { TransactionWithDetails } from './transaction-repository.protocol'

export interface IStatsRepository {
    getMonthlyTransactions(userId: string, year: number, month: number): Promise<TransactionWithDetails[]>
    getMonthlyTransactionsForCouple(coupleUserId: string, personalUserIds: string[], year: number, month: number): Promise<TransactionWithDetails[]>
    getAllTransactionsByCard(userId: string, cardId: string): Promise<Transaction[]>
    getCardsByUserId(userId: string): Promise<(Card & { savings: SavingsGoal[] })[]>
    getSavingsTotals(userId: string): Promise<number>
    getSavingsTotalsForCouple(coupleUserId: string, personalUserIds: string[]): Promise<number>
    getAccountBalance(userId: string, cardId: string): Promise<number>
}
