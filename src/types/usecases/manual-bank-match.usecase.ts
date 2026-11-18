export interface ManualBankMatchDTO {
    manual: {
        id: string
        description: string
        amount: number
        date: string
        currentInstallment: number | null
        installments: number | null
    }
    bank: {
        id: string
        description: string
        originalDescription: string | null
        amount: number
        date: string
    }
}

export interface IManualBankMatchUseCase {
    listMatches(userId: string, cardId: string, now?: Date): Promise<ManualBankMatchDTO[]>
    merge(userId: string, manualId: string, bankTransactionId: string): Promise<{ merged: number; removed: number }>
    dismiss(userId: string, manualId: string, bankTransactionId: string): Promise<void>
}
