export interface MonthDataResponse {
    month: string
    income: number
    expense: number
    balance: number
    transactionCount: number
    // Total ainda pendente das faturas de cartão de crédito desse mês — não
    // entra em `expense` (só conta o que já foi pago), mas é o número que a
    // pessoa realmente precisa saber: "quanto ainda vou pagar de fatura".
    pendingInvoiceTotal: number
    pendingInvoiceByCard: Array<{ cardId: string; name: string; bankName: string; total: number }>
    // Pendências SEM cartão vinculado (conta corrente/débito) — geralmente
    // um boleto/aluguel/PIX que a pessoa ainda precisa pagar na mão, não sai
    // sozinho como a fatura. Junto com `pendingInvoiceTotal` forma o "quanto
    // eu ainda tenho que pagar esse mês" da tela de Fechamento do Mês.
    cardlessPendingTotal: number
    // `installments`/`recurrence` deixam o consumidor agrupar em "Parcelas"
    // vs "Recorrentes" vs avulsas, sem precisar adivinhar pela descrição.
    cardlessPending: Array<{
        id: string
        description: string
        amount: number
        date: string
        categoryName: string
        installments: number | null
        currentInstallment: number | null
        recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'NONE'
    }>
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
    // { categoryId: string | null, name, color, type, total, count } — lançamentos
    // sem categoria vêm agrupados num item com categoryId null ("Sem categoria"),
    // um por tipo (receita/despesa).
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
    // `knownPersonalIds`: ids pessoais do casal já resolvidos (null = conta pessoal); omitido, o serviço resolve.
    getMonthData(userId: string, year: number, month: number, knownPersonalIds?: string[] | null): Promise<MonthDataResponse>
    getTotalBalance(userId: string, year: number, month: number): Promise<TotalBalanceResponse>
    getCardInvoices(userId: string, year: number, month: number): Promise<CardInvoiceResponse[]>
    getCategoryBreakdown(userId: string, year: number, month: number): Promise<CategoryBreakdownResponse>
    getCategoryAlerts(userId: string, year: number, month: number): Promise<CategoryAlertsResponse>
}
