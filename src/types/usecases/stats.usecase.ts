export interface MonthDataResponse {
    month: string
    income: number
    expense: number
    balance: number
    transactionCount: number
}

export interface TotalBalanceResponse {
    checkingBalance: number
    totalBalance: number
    totalSavings: number
    income: number
    expense: number
}

export interface CardInvoiceResponse {
    card: {
        id: string
        name: string
        bankName: string
        lastDigits: string
        color: string
        limit: number | null
        dueDate: number | null
    }
    transactions: any[]
    total: number
    totalPending: number
    pendingCount: number
}

export interface CategoryBreakdownResponse {
    categories: any[]
    spendingGoal: number
}

export interface CategoryAlertsResponse {
    alerts: any[]
    totalExpenses: number
    spendingGoal: number
    overBudget: boolean
}

export interface IStatsUseCase {
    getMonthData(userId: string, year: number, month: number): Promise<MonthDataResponse>
    getTotalBalance(userId: string, year: number, month: number): Promise<TotalBalanceResponse>
    getCardInvoices(userId: string, year: number, month: number): Promise<CardInvoiceResponse[]>
    getCategoryBreakdown(userId: string, year: number, month: number): Promise<CategoryBreakdownResponse>
    getCategoryAlerts(userId: string, year: number, month: number): Promise<CategoryAlertsResponse>
}
