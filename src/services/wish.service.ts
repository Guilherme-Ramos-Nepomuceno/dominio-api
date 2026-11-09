import { injectable, inject } from 'tsyringe'
import { Prisma, Wish } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IWishRepository } from '../types/protocols/wish-repository.protocol'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyRepository } from '../types/protocols/family-repository.protocol'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { ITransactionUseCase } from '../types/usecases/transaction.usecase'
import { IGoalRepository } from '../types/protocols/goal-repository.protocol'
import { IWishUseCase, WishDTO, CreateWishDTO, UpdateWishDTO, BuyWishDTO, WishCandidateDTO } from '../types/usecases/wish.usecase'
import { getPeriodKeyForDate, todayInSaoPaulo, addDays, endOfDay, round2, parseISODate } from '../utils/plan-period'

// Janela e faixa de valor de "essa compra é o desejo?" — compra recente com
// valor parecido com o estimado (preço muda um pouco, frete, desconto).
const CANDIDATE_WINDOW_DAYS = 14
const CANDIDATE_MIN_RATIO = 0.8
const CANDIDATE_MAX_RATIO = 1.2

export function toWishDTO(w: Wish): WishDTO {
    return {
        id: w.id,
        userId: w.userId,
        year: w.year,
        month: w.month,
        name: w.name,
        estimatedAmount: round2(Number(w.estimatedAmount)),
        actualAmount: w.actualAmount === null ? null : round2(Number(w.actualAmount)),
        categoryId: w.categoryId,
        priority: w.priority,
        status: w.status,
        postponedCount: w.postponedCount,
        link: w.link,
        notes: w.notes,
        transactionId: w.transactionId,
        goalId: w.goalId,
        createdByUserId: w.createdByUserId,
        createdAt: w.createdAt.toISOString(),
        updatedAt: w.updatedAt.toISOString(),
    }
}

// 'YYYY-MM-DD' vira meio-dia local (mesma convenção dos lançamentos, que não
// muda de dia com o fuso); qualquer outro formato ISO vai como veio.
function toTransactionDate(value: string): Date {
    const day = parseISODate(value)
    return day ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12) : new Date(value)
}

@injectable()
export class WishService implements IWishUseCase {
    constructor(
        @inject(TOKENS.WishRepository) private wishRepository: IWishRepository,
        @inject(TOKENS.SettingRepository) private settingRepository: ISettingRepository,
        @inject(TOKENS.CategoryRepository) private categoryRepository: ICategoryRepository,
        @inject(TOKENS.CardRepository) private cardRepository: ICardRepository,
        @inject(TOKENS.UserRepository) private userRepository: IUserRepository,
        @inject(TOKENS.FamilyRepository) private familyRepository: IFamilyRepository,
        @inject(TOKENS.TransactionRepository) private transactionRepository: ITransactionRepository,
        @inject(TOKENS.TransactionService) private transactionService: ITransactionUseCase,
        @inject(TOKENS.GoalRepository) private goalRepository: IGoalRepository,
    ) { }

    // Período atual da conta (respeita o monthStartDay dela).
    private async currentPeriodKey(userId: string, now: Date): Promise<{ year: number; month: number }> {
        const settings = await this.settingRepository.findByUserId(userId)
        return getPeriodKeyForDate(todayInSaoPaulo(now), settings?.monthStartDay ?? 1)
    }

    private async findOwn(userId: string, id: string): Promise<Wish> {
        const wish = await this.wishRepository.findById(id)
        if (!wish || wish.userId !== userId) throw new AppError('Desejo não encontrado', 404)
        return wish
    }

    private async assertExpenseCategory(userId: string, categoryId: string | null | undefined): Promise<void> {
        if (!categoryId) return
        const category = await this.categoryRepository.findById(categoryId)
        if (!category || category.userId !== userId) throw new AppError('Categoria não encontrada', 404)
        if (category.type !== 'EXPENSE') throw new AppError('O desejo precisa de uma categoria de despesa', 400)
    }

    async list(userId: string, year?: number, month?: number, now: Date = new Date()): Promise<WishDTO[]> {
        const key = year && month ? { year, month } : await this.currentPeriodKey(userId, now)
        const wishes = await this.wishRepository.findByPeriod(userId, key.year, key.month)
        return wishes.map(toWishDTO)
    }

    async create(userId: string, baseUserId: string, data: CreateWishDTO, now: Date = new Date()): Promise<WishDTO> {
        // "Do casal" vindo da conta pessoal: o desejo vai pra lista da conta
        // do casal da família (é lá que o plano do casal o enxerga).
        let targetUserId = userId
        if (data.isCasal) {
            const user = await this.userRepository.findById(userId)
            if (user && user.accountType !== 'COUPLE') {
                const couple = user.familyId ? await this.familyRepository.findCoupleAccount(user.familyId) : null
                if (!couple) throw new AppError('Sua família ainda não tem uma conta do casal', 400)
                targetUserId = couple.id
            }
        }

        await this.assertExpenseCategory(targetUserId, data.categoryId)

        const key = data.year && data.month ? { year: data.year, month: data.month } : await this.currentPeriodKey(targetUserId, now)
        const priority = (await this.wishRepository.maxPriority(targetUserId, key.year, key.month)) + 1

        const wish = await this.wishRepository.create({
            userId: targetUserId,
            year: key.year,
            month: key.month,
            name: data.name,
            estimatedAmount: round2(data.estimatedAmount),
            categoryId: data.categoryId ?? null,
            link: data.link ?? null,
            notes: data.notes ?? null,
            priority,
            status: 'OPEN',
            createdByUserId: baseUserId,
        })
        return toWishDTO(wish)
    }

    async update(userId: string, id: string, data: UpdateWishDTO): Promise<WishDTO> {
        const wish = await this.findOwn(userId, id)
        if (data.categoryId !== undefined) await this.assertExpenseCategory(userId, data.categoryId)

        const update: Prisma.WishUncheckedUpdateInput = {}
        if (data.name !== undefined) update.name = data.name
        if (data.estimatedAmount !== undefined) update.estimatedAmount = round2(data.estimatedAmount)
        if (data.actualAmount !== undefined) update.actualAmount = data.actualAmount === null ? null : round2(data.actualAmount)
        if (data.categoryId !== undefined) update.categoryId = data.categoryId
        if (data.link !== undefined) update.link = data.link
        if (data.notes !== undefined) update.notes = data.notes

        // Mudou de período: vai pro fim da lista do período novo.
        const targetYear = data.year ?? wish.year
        const targetMonth = data.month ?? wish.month
        if (targetYear !== wish.year || targetMonth !== wish.month) {
            update.year = targetYear
            update.month = targetMonth
            update.priority = (await this.wishRepository.maxPriority(userId, targetYear, targetMonth)) + 1
        }

        // Desfaz compra marcada por engano (a transação continua existindo).
        if (data.status === 'OPEN') {
            if (wish.status !== 'BOUGHT' && wish.status !== 'OPEN') throw new AppError('Só um desejo comprado pode voltar pra lista', 400)
            update.status = 'OPEN'
            update.transactionId = null
            update.actualAmount = null
        }

        return toWishDTO(await this.wishRepository.update(id, update))
    }

    async remove(userId: string, id: string): Promise<WishDTO> {
        await this.findOwn(userId, id)
        return toWishDTO(await this.wishRepository.update(id, { status: 'REMOVED' }))
    }

    async reorder(userId: string, ids: string[]): Promise<WishDTO[]> {
        const unique = Array.from(new Set(ids))
        const wishes = await Promise.all(unique.map((id) => this.wishRepository.findById(id)))
        if (wishes.some((w) => !w || w.userId !== userId)) throw new AppError('Desejo não encontrado', 404)

        await this.wishRepository.reorder(userId, unique)
        const first = wishes[0]!
        const updated = await this.wishRepository.findByPeriod(userId, first.year, first.month)
        return updated.map(toWishDTO)
    }

    async candidates(userId: string, id: string, now: Date = new Date()): Promise<WishCandidateDTO[]> {
        const wish = await this.findOwn(userId, id)
        const estimated = Number(wish.estimatedAmount)
        const today = todayInSaoPaulo(now)

        const transactions = await this.transactionRepository.findAll({
            userId,
            type: 'EXPENSE',
            dateFrom: addDays(today, -CANDIDATE_WINDOW_DAYS),
            dateTo: endOfDay(today),
        })
        const inRange = transactions.filter((t) => {
            const amount = Number(t.amount)
            return t.status !== 'CANCELLED' && amount >= estimated * CANDIDATE_MIN_RATIO && amount <= estimated * CANDIDATE_MAX_RATIO
        })
        const linked = new Set(await this.wishRepository.findLinkedTransactionIds(inRange.map((t) => t.id)))

        return inRange
            .filter((t) => !linked.has(t.id))
            .map((t) => ({
                id: t.id,
                description: t.description,
                amount: round2(Number(t.amount)),
                date: t.date.toISOString(),
                categoryId: t.categoryId,
                cardId: t.cardId,
            }))
    }

    async buy(userId: string, id: string, data: BuyWishDTO): Promise<WishDTO> {
        const wish = await this.findOwn(userId, id)
        if (wish.status !== 'OPEN') throw new AppError('Só um desejo em aberto pode ser marcado como comprado', 400)

        let transactionId: string
        let amount: number

        if (data.transactionId) {
            const transaction = await this.transactionService.findById(userId, data.transactionId)
            if (transaction.type !== 'EXPENSE') throw new AppError('A compra precisa ser uma despesa', 400)
            const linked = await this.wishRepository.findLinkedTransactionIds([transaction.id])
            if (linked.length > 0) throw new AppError('Essa compra já está ligada a outro desejo', 409)
            transactionId = transaction.id
            amount = Number(transaction.amount)
        } else if (data.transaction) {
            // Compra nova lançada daqui: na categoria do desejo (ou sem
            // categoria, cai na caixa de entrada). Lado crédito de cartão fica
            // pendente até pagar a fatura — mesma regra do import de extrato.
            const tx = data.transaction
            let status: 'PAID' | 'PENDING' = 'PAID'
            if (tx.cardId) {
                const card = await this.cardRepository.findById(tx.cardId)
                if (!card || card.userId !== userId) throw new AppError('Cartão não encontrado', 404)
                const isCreditSide = card.hasCredit && (!card.hasDebit || tx.paymentMethod === 'CREDIT')
                if (isCreditSide) status = 'PENDING'
            }
            const created = await this.transactionService.create(userId, {
                description: tx.description || wish.name,
                amount: tx.amount,
                type: 'EXPENSE',
                status,
                date: toTransactionDate(tx.date),
                categoryId: wish.categoryId ?? null,
                cardId: tx.cardId,
                paymentMethod: tx.paymentMethod,
            })
            transactionId = created.id
            amount = tx.amount
        } else {
            throw new AppError('Informe a compra (transactionId) ou os dados da transação', 400)
        }

        const updated = await this.wishRepository.update(id, {
            status: 'BOUGHT',
            actualAmount: round2(amount),
            transactionId,
        })
        return toWishDTO(updated)
    }

    // Mesmo efeito da decisão "virar objetivo" do fechamento, mas a qualquer
    // momento do mês: cria o objetivo e o desejo sai da fila (status GOAL).
    async toGoal(userId: string, id: string): Promise<WishDTO> {
        const wish = await this.findOwn(userId, id)
        if (wish.status !== 'OPEN') throw new AppError('Só um desejo em aberto pode virar objetivo', 400)
        const goal = await this.goalRepository.create({ userId, name: wish.name, targetAmount: wish.estimatedAmount, currentAmount: 0 })
        return toWishDTO(await this.wishRepository.update(id, { status: 'GOAL', goalId: goal.id }))
    }
}
