export interface InvestmentAllocationInput {
    savingsGoalId: string
    amount: number
}

export interface AddSourceInput {
    // Sem reserva, vai para Guardado.
    savingsGoalId?: string
    name: string
    amount: number
    // Detalha o que já estava no saldo da reserva, sem somar de novo.
    fromRest?: boolean
}

export interface UpdateSourceInput {
    name?: string
    // Valor de hoje (absoluto). Zero remove a fonte.
    amount?: number
    // Passar para outra reserva.
    savingsGoalId?: string
}

export interface AdjustmentDTO {
    id: string
    investmentId: string | null
    message: string
    amount: number
    createdAt: string
}

export interface ISavingsCompositionUseCase {
    reconcile(userId: string): Promise<void>
    setInvestmentAllocations(userId: string, investmentId: string, items: InvestmentAllocationInput[]): Promise<void>
    releaseGoalInvestments(userId: string, goalId: string): Promise<void>
    addSource(userId: string, input: AddSourceInput): Promise<{ id: string }>
    updateSource(userId: string, id: string, input: UpdateSourceInput): Promise<void>
    deleteSource(userId: string, id: string): Promise<void>
    listAdjustments(userId: string): Promise<AdjustmentDTO[]>
    dismissAdjustment(userId: string, id: string): Promise<void>
}
