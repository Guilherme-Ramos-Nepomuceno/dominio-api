export interface SyncMutation {
    entity: 'transaction' | 'card' | 'category' | 'goal' | 'savingsGoal' | 'setting'
    action: 'create' | 'update' | 'delete'
    data?: any
    id?: string
}

export interface SyncResponse {
    processed: number
    results: any[]
}

export interface ISyncUseCase {
    bulkSync(userId: string, mutations: SyncMutation[]): Promise<SyncResponse>
}
