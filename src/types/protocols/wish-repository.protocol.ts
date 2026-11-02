import { Prisma, Wish, WishStatus } from '@prisma/client'

export interface IWishRepository {
    // Desejos de um período, por prioridade (crescente). Sem `statuses` = todos.
    findByPeriod(userId: string, year: number, month: number, statuses?: WishStatus[]): Promise<Wish[]>
    findById(id: string): Promise<Wish | null>
    create(data: Prisma.WishUncheckedCreateInput): Promise<Wish>
    update(id: string, data: Prisma.WishUncheckedUpdateInput): Promise<Wish>
    // Maior prioridade usada no período (-1 se não houver nenhum desejo).
    maxPriority(userId: string, year: number, month: number): Promise<number>
    // Reatribui prioridade 0..n na ordem dos ids (todos da conta).
    reorder(userId: string, ids: string[]): Promise<void>
    // Quais dessas transações já estão ligadas a algum desejo.
    findLinkedTransactionIds(transactionIds: string[]): Promise<string[]>
    // Desejos comprados (status BOUGHT) com mês do plano no ano dado.
    countBoughtInYear(userId: string, year: number): Promise<number>
}
