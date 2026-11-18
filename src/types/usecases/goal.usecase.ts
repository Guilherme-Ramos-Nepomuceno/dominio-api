export interface CreateGoalDTO {
    name: string
    targetAmount: number
    deadline?: Date
    icon?: string
}

// Objetivo como a tela recebe: `currentAmount` é a soma das reservas alocadas.
export interface GoalView {
    id: string
    userId: string
    name: string
    targetAmount: number
    currentAmount: number
    deadline: Date | null
    icon: string | null
    allocations: { savingsGoalId: string; name: string; amount: number }[]
    createdAt: Date
    updatedAt: Date
}

export interface IGoalUseCase {
    create(userId: string, data: CreateGoalDTO): Promise<GoalView>
    findAll(userId: string): Promise<GoalView[]>
    findById(userId: string, id: string): Promise<GoalView>
    update(userId: string, id: string, data: Partial<CreateGoalDTO>): Promise<GoalView>
    delete(userId: string, id: string): Promise<void>
    allocate(userId: string, goalId: string, savingsGoalId: string, amount: number): Promise<GoalView>
    removeAllocation(userId: string, goalId: string, savingsGoalId: string): Promise<GoalView>
}
