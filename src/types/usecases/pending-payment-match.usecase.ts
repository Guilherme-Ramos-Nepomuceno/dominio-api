export interface PendingPaymentMatchDTO {
    pendingId: string
    transaction: {
        id: string
        description: string
        originalDescription: string | null
        amount: number
        date: string
        cardId: string | null
        cardName: string | null
    }
}

export interface IPendingPaymentMatchUseCase {
    listMatches(userId: string, now?: Date): Promise<PendingPaymentMatchDTO[]>
    settle(userId: string, pendingId: string, transactionId: string): Promise<void>
    dismiss(userId: string, pendingId: string, transactionId: string): Promise<void>
}
