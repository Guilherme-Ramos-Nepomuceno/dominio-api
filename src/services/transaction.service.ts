import { injectable, inject } from 'tsyringe'
import { ITransactionRepository, TransactionWithDetails } from '../types/protocols/transaction-repository.protocol'
import { ITransactionUseCase, CreateTransactionDTO, TransactionFiltersDTO } from '../types/usecases/transaction.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'

@injectable()
export class TransactionService implements ITransactionUseCase {
    constructor(
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
    ) { }

    async create(userId: string, data: CreateTransactionDTO): Promise<TransactionWithDetails> {
        return this.transactionRepository.create({ ...data, userId })
    }

    async findAll(userId: string, filters: TransactionFiltersDTO): Promise<TransactionWithDetails[]> {
        return this.transactionRepository.findAll({ userId, ...filters })
    }

    async findById(userId: string, id: string): Promise<TransactionWithDetails> {
        const transaction = await this.transactionRepository.findById(id)
        if (!transaction || transaction.userId !== userId) {
            throw new AppError('Transação não encontrada', 404)
        }
        return transaction
    }

    async update(userId: string, id: string, data: Partial<CreateTransactionDTO>): Promise<TransactionWithDetails> {
        await this.findById(userId, id)
        return this.transactionRepository.update(id, data)
    }

    async delete(userId: string, id: string): Promise<void> {
        await this.findById(userId, id)
        await this.transactionRepository.delete(id)
    }

    async deleteAll(userId: string): Promise<{ deletedCount: number }> {
        const result = await this.transactionRepository.deleteAllByUserId(userId)
        return { deletedCount: result.count }
    }

    async markAsPaid(userId: string, transactionId: string, cardId?: string, confirmDate?: string): Promise<TransactionWithDetails> {
        const transaction = await this.findById(userId, transactionId)
        if (transaction.status === 'PAID') {
            throw new AppError('Transação já está paga', 400)
        }

        const updateData: any = { status: 'PAID' }
        if (cardId) updateData.cardId = cardId
        if (confirmDate) updateData.date = new Date(confirmDate)

        return this.transactionRepository.update(transactionId, updateData)
    }

    async cancel(userId: string, transactionId: string): Promise<TransactionWithDetails> {
        const transaction = await this.findById(userId, transactionId)
        if (transaction.status === 'CANCELLED') {
            throw new AppError('Transação já está cancelada', 400)
        }

        return this.transactionRepository.update(transactionId, { status: 'CANCELLED' })
    }

    async cancelRecurrence(userId: string, transactionId: string): Promise<{ cancelledCount: number }> {
        const transaction = await this.findById(userId, transactionId)

        if (transaction.recurrence === 'NONE' && !transaction.parentId) {
            throw new AppError('Esta transação não faz parte de uma recorrência', 400)
        }

        const headId = transaction.parentId ?? transaction.id
        const result = await this.transactionRepository.cancelSeriesFrom(userId, headId, transaction.date)

        return { cancelledCount: result.count }
    }

    async payFullInvoice(userId: string, cardId: string, month: string): Promise<{ paidCount: number }> {
        const [year, monthNum] = month.split('-').map(Number)
        const startDate = new Date(year, monthNum - 1, 1)
        const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999)

        const transactions = await this.transactionRepository.findAll({
            userId,
            cardId,
            status: 'PENDING',
        })

        const monthTransactions = transactions.filter((t: any) => {
            const tDate = new Date(t.date).getTime()
            return tDate >= startDate.getTime() && tDate <= endDate.getTime()
        })

        if (monthTransactions.length === 0) {
            throw new AppError('Nenhuma transação pendente encontrada para esta fatura', 400)
        }

        const ids = monthTransactions.map((t: any) => t.id)
        await this.transactionRepository.updateMany(ids, { status: 'PAID' })

        return { paidCount: ids.length }
    }

    async payPartialInvoice(userId: string, cardId: string, month: string, amount: number): Promise<{ paidCount: number }> {
        if (amount <= 0) throw new AppError('Valor deve ser maior que zero', 400)

        const [year, monthNum] = month.split('-').map(Number)
        const startDate = new Date(year, monthNum - 1, 1)
        const endDate = new Date(year, monthNum, 0, 23, 59, 59, 999)

        const transactions = await this.transactionRepository.findAll({
            userId,
            cardId,
            status: 'PENDING',
        })

        const monthTransactions = transactions
            .filter((t: any) => {
                const tDate = new Date(t.date).getTime()
                return tDate >= startDate.getTime() && tDate <= endDate.getTime()
            })
            .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())

        const totalPending = monthTransactions.reduce((sum: number, t: any) => sum + Number(t.amount), 0)
        if (amount > totalPending) {
            throw new AppError('Valor excede o total pendente da fatura', 400)
        }

        let remaining = amount
        const transactionsToPay: string[] = []

        for (const transaction of monthTransactions) {
            const tAmount = Number(transaction.amount)
            if (remaining >= tAmount) {
                transactionsToPay.push(transaction.id)
                remaining -= tAmount
            } else {
                break
            }
        }

        if (transactionsToPay.length > 0) {
            await this.transactionRepository.updateMany(transactionsToPay, { status: 'PAID' })
        }

        return { paidCount: transactionsToPay.length }
    }

    async getPendingVisible(userId: string, creditCardIds: string[]): Promise<TransactionWithDetails[]> {
        const pending = await this.transactionRepository.findPendingByUserId(userId)

        // Exclui transações de cartão de crédito das pendências visíveis
        const filtered = pending.filter((t: any) => {
            if (t.cardId && creditCardIds.includes(t.cardId)) return false
            return true
        })

        // Agrupa recorrentes/parcelas — mostra apenas a mais antiga
        const grouped = new Map<string, any>()
        const singles: any[] = []

        filtered.forEach((t: any) => {
            const isRecurring = t.recurrence && t.recurrence !== 'NONE'
            const isInstallment = (t as any).installments && (t as any).installments > 1

            if (!isRecurring && !isInstallment) {
                singles.push(t)
                return
            }

            const groupId = (t as any).parentId || t.description
            const existing = grouped.get(groupId)

            if (!existing || new Date(t.date) < new Date(existing.date)) {
                grouped.set(groupId, t)
            }
        })

        return [...singles, ...Array.from(grouped.values())].sort(
            (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        )
    }

    async transfer(userId: string, fromCardId: string, toCardId: string, amount: number, description?: string): Promise<{ success: boolean }> {
        if (fromCardId === toCardId) throw new AppError('Selecione contas diferentes', 400)
        if (amount <= 0) throw new AppError('Valor deve ser maior que zero', 400)

        // Expense transaction (money leaving)
        await this.transactionRepository.create({
            userId,
            description: description || 'Transferência entre contas',
            amount,
            type: 'EXPENSE',
            status: 'PAID',
            date: new Date(),
            categoryId: 'transfer_expense',
            cardId: fromCardId,
            recurrence: 'NONE',
        } as any)

        // Income transaction (money entering)
        await this.transactionRepository.create({
            userId,
            description: description || 'Transferência entre contas',
            amount,
            type: 'INCOME',
            status: 'PAID',
            date: new Date(),
            categoryId: 'transfer_income',
            cardId: toCardId,
            recurrence: 'NONE',
        } as any)

        return { success: true }
    }
}
