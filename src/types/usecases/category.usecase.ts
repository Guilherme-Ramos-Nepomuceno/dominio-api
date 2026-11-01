import { Category } from '@prisma/client'

export interface CreateCategoryDTO {
    name: string
    color: string
    type: 'INCOME' | 'EXPENSE'
    icon?: string
    // Transferência/pagamento de fatura: dinheiro que sai de um lado e entra
    // no outro, sem representar receita/despesa real. Só categorias de
    // sistema (ensureSystemCategory no frontend) passam isso — categorias
    // comuns criadas pelo usuário nunca setam essa flag.
    excludedFromTotals?: boolean
    // Grupo do plano do mês — só categoria de despesa.
    groupId?: string | null
}

export interface ICategoryUseCase {
    create(userId: string, data: CreateCategoryDTO): Promise<Category>
    findAll(userId: string): Promise<Category[]>
    findById(userId: string, id: string): Promise<Category>
    update(userId: string, id: string, data: Partial<CreateCategoryDTO>): Promise<Category>
    delete(userId: string, id: string): Promise<Category>
}
