import { CategorySuggestion, RuleSuggestion } from './categorization.usecase'

export interface InboxTransactionDTO {
    id: string
    description: string
    amount: number
    date: string
    type: 'INCOME' | 'EXPENSE'
    cardId: string | null
    paymentMethod: 'CREDIT' | 'DEBIT' | null
}

export interface InboxGroupDTO {
    // Identificador estável do grupo (tipo + nome, ou tipo + texto genérico).
    key: string
    // null = lançamento sem comerciante reconhecível (fica sozinho no grupo).
    merchantKey: string | null
    // Descrição do lançamento mais recente do grupo.
    label: string
    count: number
    totalAmount: number
    suggestion: CategorySuggestion | null
    transactions: InboxTransactionDTO[]
}

export interface InboxResponseDTO {
    total: number
    groups: InboxGroupDTO[]
}

export interface IInboxUseCase {
    getInbox(userId: string): Promise<InboxResponseDTO>
    countInbox(userId: string): Promise<number>
    categorize(userId: string, transactionIds: string[], categoryId: string): Promise<{ updated: number; ruleSuggestion: RuleSuggestion | null }>
}
