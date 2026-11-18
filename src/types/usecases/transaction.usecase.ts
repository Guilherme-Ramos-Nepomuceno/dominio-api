import { TransactionStatus, CategorizedBy, Transaction } from '@prisma/client'
import { TransactionWithDetails } from '../protocols/transaction-repository.protocol'
import { RuleSuggestion, RuleConflict } from './categorization.usecase'

export interface CreateTransactionDTO {
    description: string
    amount: number
    type: 'INCOME' | 'EXPENSE'
    status?: TransactionStatus
    date: Date
    recurrence?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'NONE'
    parentId?: string
    installments?: number
    currentInstallment?: number
    // Ausente/null = sem categoria (caixa de entrada).
    categoryId?: string | null
    // Origem da categoria — preenchido pelo próprio service quando ausente
    // (MANUAL se tem categoria, null se não tem). Import/Pluggy informam
    // quando a categoria veio de uma sugestão automática.
    categorizedBy?: CategorizedBy | null
    // Estorno: categoria de despesa de onde ele desconta (null = no "Estorno").
    refundCategoryId?: string | null
    cardId?: string
    paymentMethod?: 'CREDIT' | 'DEBIT'
    isCasal?: boolean
    // Import de extrato: descrição crua do banco e id único (FITID) — nulos
    // pra transações criadas manualmente.
    originalDescription?: string
    externalId?: string
}

export interface TransactionFiltersDTO {
    month?: string
    type?: 'INCOME' | 'EXPENSE'
    status?: TransactionStatus
    cardId?: string
    categoryId?: string
    // Lista enxuta: só os campos da transação, sem categoria/cartão/filhos
    // aninhados (o app cruza pelos ids). Sem isso, resposta de sempre.
    compact?: boolean
}

export interface TransferToFamilyMemberDTO {
    fromCardId: string
    toMemberId: string
    toCardId: string
    amount: number
    description?: string
}

// Cria só UMA ponta de uma transferência familiar, na conta de um membro da
// família — usada quando a outra ponta já existe (ex: veio de um import de
// extrato), então não faz sentido usar transferToFamilyMember (que cria as
// duas de uma vez e duplicaria a ponta já existente).
export interface CreateTransactionForFamilyMemberDTO {
    toMemberId: string
    toCardId: string
    amount: number
    date: string
    type: 'INCOME' | 'EXPENSE'
    description?: string
}

export interface ITransactionUseCase {
    create(userId: string, data: CreateTransactionDTO): Promise<TransactionWithDetails>
    findAll(userId: string, filters: TransactionFiltersDTO): Promise<TransactionWithDetails[] | Transaction[]>
    findById(userId: string, id: string): Promise<TransactionWithDetails>
    // Trocou a categoria na mão: pode vir `ruleSuggestion` (vira regra?) ou
    // `ruleConflict` (o lançamento estava numa regra — atualiza a regra?).
    update(userId: string, id: string, data: Partial<CreateTransactionDTO>): Promise<TransactionWithDetails & { ruleSuggestion?: RuleSuggestion; ruleConflict?: RuleConflict }>
    delete(userId: string, id: string): Promise<any>
    deleteAll(userId: string): Promise<{ deletedCount: number }>
    markAsPaid(userId: string, transactionId: string, cardId?: string, confirmDate?: string, paidByUserId?: string): Promise<TransactionWithDetails>
    cancel(userId: string, transactionId: string): Promise<TransactionWithDetails>
    cancelRecurrence(userId: string, transactionId: string): Promise<{ cancelledCount: number }>
    payFullInvoice(userId: string, cardId: string, month: string): Promise<{ paidCount: number }>
    payPartialInvoice(userId: string, cardId: string, month: string, amount: number): Promise<{ paidCount: number }>
    getPendingVisible(userId: string, creditCardIds: string[]): Promise<TransactionWithDetails[]>
    transfer(userId: string, fromCardId: string, toCardId: string, amount: number, description?: string): Promise<{ success: boolean }>
    transferToFamilyMember(userId: string, dto: TransferToFamilyMemberDTO): Promise<{ success: boolean }>
    createTransactionForFamilyMember(userId: string, dto: CreateTransactionForFamilyMemberDTO): Promise<{ success: boolean }>
}
