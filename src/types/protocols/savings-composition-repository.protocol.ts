export interface InvestmentWithRows {
    id: string
    name: string
    balance: number
    status: string | null
    // Ligação antiga (investimento inteiro para uma reserva), só para converter.
    legacyGoalId: string | null
    rows: { goalId: string; goalName: string; amount: number }[]
}

export interface GoalSummary {
    id: string
    userId: string
    name: string
    currentAmount: number
    isDefault: boolean
}

export interface SourceRow {
    id: string
    savingsGoalId: string
    userId: string
    name: string
    amount: number
}

export interface ObjectiveAllocationRow {
    goalId: string // objetivo
    goalName: string
    amount: number
}

export interface AdjustmentRow {
    id: string
    investmentId: string | null
    message: string
    amount: number
    createdAt: Date
}

export interface ISavingsCompositionRepository {
    listInvestments(userId: string): Promise<InvestmentWithRows[]>
    getInvestment(userId: string, id: string): Promise<InvestmentWithRows | null>
    replaceInvestmentRows(investmentId: string, rows: { goalId: string; amount: number }[]): Promise<void>

    findGoals(ids: string[]): Promise<GoalSummary[]>
    findDefaultGoal(userId: string): Promise<GoalSummary | null>
    createDefaultGoal(userId: string): Promise<GoalSummary>
    setGoalBalance(goalId: string, amount: number): Promise<void>
    findGoalInvestmentRows(goalId: string): Promise<{ investmentId: string; amount: number }[]>

    listObjectiveAllocations(savingsGoalId: string): Promise<ObjectiveAllocationRow[]>
    setObjectiveAllocation(objectiveId: string, savingsGoalId: string, amount: number): Promise<void>

    listSources(savingsGoalId: string): Promise<SourceRow[]>
    findSource(id: string): Promise<SourceRow | null>
    createSource(savingsGoalId: string, name: string, amount: number): Promise<SourceRow>
    updateSource(id: string, data: { name?: string; amount?: number; savingsGoalId?: string }): Promise<void>
    deleteSource(id: string): Promise<void>

    createAdjustment(userId: string, data: { investmentId: string | null; message: string; amount: number }): Promise<void>
    listAdjustments(userId: string): Promise<AdjustmentRow[]>
    dismissAdjustment(userId: string, id: string): Promise<void>
}
