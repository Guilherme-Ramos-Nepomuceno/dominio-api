export type WishStatusDTO = 'OPEN' | 'BOUGHT' | 'POSTPONED' | 'GOAL' | 'REMOVED'

export interface WishDTO {
    id: string
    userId: string
    year: number
    month: number
    name: string
    estimatedAmount: number
    actualAmount: number | null
    categoryId: string | null
    priority: number
    status: WishStatusDTO
    postponedCount: number
    link: string | null
    notes: string | null
    transactionId: string | null
    goalId: string | null
    createdByUserId: string | null
    createdAt: string
    updatedAt: string
}

export interface CreateWishDTO {
    name: string
    estimatedAmount: number
    categoryId?: string | null
    link?: string | null
    notes?: string | null
    year?: number
    month?: number
    // Vindo da conta pessoal: grava o desejo na conta do casal da família.
    isCasal?: boolean
}

export interface UpdateWishDTO {
    name?: string
    estimatedAmount?: number
    actualAmount?: number | null
    categoryId?: string | null
    link?: string | null
    notes?: string | null
    year?: number
    month?: number
    // Só 'OPEN' — desfaz uma compra marcada por engano (desliga a transação).
    status?: 'OPEN'
}

export interface BuyWishDTO {
    transactionId?: string
    transaction?: {
        amount: number
        date: string
        cardId?: string
        paymentMethod?: 'CREDIT' | 'DEBIT'
        description?: string
    }
}

export interface WishCandidateDTO {
    id: string
    description: string
    amount: number
    date: string
    categoryId: string | null
    cardId: string | null
}

export interface IWishUseCase {
    list(userId: string, year?: number, month?: number, now?: Date): Promise<WishDTO[]>
    create(userId: string, baseUserId: string, data: CreateWishDTO, now?: Date): Promise<WishDTO>
    update(userId: string, id: string, data: UpdateWishDTO): Promise<WishDTO>
    remove(userId: string, id: string): Promise<WishDTO>
    reorder(userId: string, ids: string[]): Promise<WishDTO[]>
    candidates(userId: string, id: string, now?: Date): Promise<WishCandidateDTO[]>
    buy(userId: string, id: string, data: BuyWishDTO): Promise<WishDTO>
    // Desejo grande demais para um mês vira objetivo (meta = valor estimado).
    toGoal(userId: string, id: string): Promise<WishDTO>
}
