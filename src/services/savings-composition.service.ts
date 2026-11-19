import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import {
    ISavingsCompositionRepository,
    GoalSummary,
    InvestmentWithRows,
} from '../types/protocols/savings-composition-repository.protocol'
import {
    ISavingsCompositionUseCase,
    InvestmentAllocationInput,
    AddSourceInput,
    UpdateSourceInput,
    AdjustmentDTO,
} from '../types/usecases/savings-composition.usecase'
import { distributeDelta, isLikelyWithdrawal, shrinkObjectiveAllocations, composeManualPart, sumRows } from '../utils/savings-composition'
import { formatBRL, sumAmounts, roundMoney } from '../utils/goal-allocation'

const EPS = 0.000001

const isActive = (inv: Pick<InvestmentWithRows, 'status' | 'balance'>) => inv.status !== 'TOTAL_WITHDRAWAL' && inv.balance > 0

function joinNames(names: string[]): string {
    if (names.length <= 1) return names.join('')
    return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`
}

interface Cut {
    objectiveName: string
    from: number
    to: number
}

// Composição do saldo das reservas (PRD-001, ADR-033): a reserva padrão
// Guardado, a divisão dos investimentos do banco entre reservas, as fontes
// digitadas à mão e o ajuste automático quando o saldo muda. O `currentAmount`
// da reserva continua sendo o total gravado; aqui só se mantém ele certo.
@injectable()
export class SavingsCompositionService implements ISavingsCompositionUseCase {
    constructor(@inject(TOKENS.SavingsCompositionRepository) private repo: ISavingsCompositionRepository) { }

    private async ensureDefault(userId: string): Promise<GoalSummary> {
        return (await this.repo.findDefaultGoal(userId)) ?? (await this.repo.createDefaultGoal(userId))
    }

    private async ownedGoal(userId: string, goalId: string): Promise<GoalSummary> {
        const [goal] = await this.repo.findGoals([goalId])
        if (!goal || goal.userId !== userId) throw new AppError('Reserva não encontrada', 404)
        return goal
    }

    // Aplica mudanças de saldo às reservas.
    // - 'strict' (a pessoa pediu): recusa se o novo saldo não cobre o que já está
    //   separado para objetivos, sem gravar nada.
    // - 'auto' (resgate, retirada, queda): grava e corta a separação dos
    //   objetivos o mínimo necessário, devolvendo o que cortou.
    private async applyDeltas(deltas: Map<string, number>, mode: 'auto' | 'strict'): Promise<Cut[]> {
        const entries = [...deltas.entries()].filter(([, delta]) => Math.abs(delta) > EPS)
        if (entries.length === 0) return []
        const goals = new Map((await this.repo.findGoals(entries.map(([id]) => id))).map((g) => [g.id, g]))

        const plan: { goal: GoalSummary; balance: number; objectives: Awaited<ReturnType<ISavingsCompositionRepository['listObjectiveAllocations']>> }[] = []
        for (const [id, delta] of entries) {
            const goal = goals.get(id)
            if (!goal) continue
            const balance = Math.max(0, roundMoney(goal.currentAmount + delta))
            const objectives = await this.repo.listObjectiveAllocations(id)
            const allocated = sumAmounts(objectives)
            if (mode === 'strict' && delta < 0 && allocated > balance + EPS) {
                throw new AppError(`${goal.name} tem ${formatBRL(allocated)} separado para objetivos. Tire dos objetivos antes de reduzir.`, 400)
            }
            plan.push({ goal, balance, objectives })
        }

        const cuts: Cut[] = []
        for (const { goal, balance, objectives } of plan) {
            await this.repo.setGoalBalance(goal.id, balance)
            if (mode === 'strict') continue
            for (const cut of shrinkObjectiveAllocations(balance, objectives.map((o) => ({ goalId: o.goalId, amount: o.amount })))) {
                await this.repo.setObjectiveAllocation(cut.goalId, goal.id, cut.to)
                cuts.push({ objectiveName: objectives.find((o) => o.goalId === cut.goalId)?.goalName ?? 'objetivo', from: cut.from, to: cut.to })
            }
        }
        return cuts
    }

    private cutsSentence(cuts: Cut[]): string {
        const names = [...new Set(cuts.map((c) => c.objectiveName))]
        return `O separado para ${joinNames(names)} foi reduzido para caber no saldo.`
    }

    // Faz cada investimento do banco bater com as partes das reservas:
    // converte a ligação antiga, manda o que não tem destino para Guardado e
    // aplica resgate e rendimento. Idempotente: sem mudança, não grava nada.
    async reconcile(userId: string): Promise<void> {
        const investments = await this.repo.listInvestments(userId)
        if (investments.length === 0) return

        const deltas = new Map<string, number>()
        const addDelta = (goalId: string, delta: number) => deltas.set(goalId, roundMoney((deltas.get(goalId) ?? 0) + delta))
        let defaultGoal = await this.repo.findDefaultGoal(userId)
        const getDefault = async () => (defaultGoal ??= await this.repo.createDefaultGoal(userId))

        // Ligação antiga: o investimento inteiro era de uma reserva, e o saldo
        // dela já era a soma deles. Vira parte com o valor atual; o saldo da
        // reserva só acompanha a diferença que o banco trouxe desde então.
        const legacy = new Map<string, InvestmentWithRows[]>()
        for (const inv of investments) {
            if (inv.rows.length === 0 && inv.legacyGoalId && isActive(inv)) {
                legacy.set(inv.legacyGoalId, [...(legacy.get(inv.legacyGoalId) ?? []), inv])
            }
        }
        for (const [goalId, list] of legacy) {
            const [goal] = await this.repo.findGoals([goalId])
            if (!goal || goal.userId !== userId) continue
            for (const inv of list) {
                await this.repo.replaceInvestmentRows(inv.id, [{ goalId, amount: inv.balance }])
                inv.rows = [{ goalId, goalName: goal.name, amount: inv.balance }]
            }
            addDelta(goalId, roundMoney(sumRows(list.map((i) => ({ amount: i.balance }))) - goal.currentAmount))
        }

        const withdrawals: { investmentId: string; name: string; drop: number; from: string[] }[] = []
        for (const inv of investments) {
            const target = isActive(inv) ? inv.balance : 0
            const total = sumRows(inv.rows)

            if (inv.rows.length === 0) {
                if (target <= 0) continue
                const def = await getDefault()
                await this.repo.replaceInvestmentRows(inv.id, [{ goalId: def.id, amount: target }])
                addDelta(def.id, target)
                continue
            }

            const diff = roundMoney(target - total)
            if (Math.abs(diff) < EPS) continue

            const withdrawal = diff < 0 && isLikelyWithdrawal(total, target)
            const next = distributeDelta(inv.rows.map((r) => ({ goalId: r.goalId, amount: r.amount })), diff, defaultGoal?.id ?? '', withdrawal || diff > 0)
            await this.repo.replaceInvestmentRows(inv.id, next)

            const decreased: string[] = []
            for (const row of inv.rows) {
                const after = next.find((n) => n.goalId === row.goalId)?.amount ?? 0
                const change = roundMoney(after - row.amount)
                addDelta(row.goalId, change)
                if (change < 0) decreased.push(row.goalName)
            }
            if (withdrawal) withdrawals.push({ investmentId: inv.id, name: inv.name, drop: -diff, from: decreased })
        }

        const cuts = await this.applyDeltas(deltas, 'auto')

        const sentence = cuts.length > 0 ? ` ${this.cutsSentence(cuts)}` : ''
        for (const [index, w] of withdrawals.entries()) {
            const from = w.from.length > 0 ? ` Tirei de ${joinNames(w.from)}.` : ''
            const message = `Você resgatou ${formatBRL(w.drop)} de ${w.name}.${from}${index === withdrawals.length - 1 ? sentence : ''}`
            await this.repo.createAdjustment(userId, { investmentId: w.investmentId, message, amount: w.drop })
        }
        if (withdrawals.length === 0 && cuts.length > 0) {
            await this.repo.createAdjustment(userId, { investmentId: null, message: this.cutsSentence(cuts), amount: 0 })
        }
    }

    // A pessoa divide o valor de um investimento entre reservas. O que ela não
    // direciona fica em Guardado.
    async setInvestmentAllocations(userId: string, investmentId: string, items: InvestmentAllocationInput[]): Promise<void> {
        await this.reconcile(userId)
        const inv = await this.repo.getInvestment(userId, investmentId)
        if (!inv) throw new AppError('Investimento não encontrado', 404)
        if (!isActive(inv)) throw new AppError('Esse investimento já foi resgatado.', 400)

        const def = await this.ensureDefault(userId)
        const merged = new Map<string, number>()
        for (const item of items) {
            const amount = roundMoney(item.amount)
            if (!(amount > 0) || item.savingsGoalId === def.id) continue
            merged.set(item.savingsGoalId, roundMoney((merged.get(item.savingsGoalId) ?? 0) + amount))
        }
        for (const goalId of merged.keys()) await this.ownedGoal(userId, goalId)

        const assigned = sumRows([...merged.values()].map((amount) => ({ amount })))
        if (assigned > inv.balance + EPS) {
            throw new AppError(`Você dividiu ${formatBRL(assigned)}, mas esse investimento tem ${formatBRL(inv.balance)}.`, 400)
        }
        const remainder = roundMoney(inv.balance - assigned)
        const next = [...merged.entries()].map(([goalId, amount]) => ({ goalId, amount }))
        if (remainder > 0) next.push({ goalId: def.id, amount: remainder })

        const deltas = new Map<string, number>()
        const goalIds = new Set([...inv.rows.map((r) => r.goalId), ...next.map((r) => r.goalId)])
        for (const goalId of goalIds) {
            const before = inv.rows.find((r) => r.goalId === goalId)?.amount ?? 0
            const after = next.find((r) => r.goalId === goalId)?.amount ?? 0
            deltas.set(goalId, roundMoney(after - before))
        }
        await this.applyDeltas(deltas, 'strict')
        await this.repo.replaceInvestmentRows(inv.id, next)
    }

    // Antes de excluir uma reserva: a parte dela nos investimentos do banco
    // continua guardada, então volta para Guardado em vez de sumir.
    async releaseGoalInvestments(userId: string, goalId: string): Promise<void> {
        const mine = await this.repo.findGoalInvestmentRows(goalId)
        if (mine.length === 0) return
        const def = await this.ensureDefault(userId)
        if (def.id === goalId) return
        const investments = (await this.repo.listInvestments(userId)).filter((i) => mine.some((m) => m.investmentId === i.id))
        let moved = 0
        for (const inv of investments) {
            const part = inv.rows.find((r) => r.goalId === goalId)?.amount ?? 0
            const next = inv.rows.filter((r) => r.goalId !== goalId).map((r) => ({ goalId: r.goalId, amount: r.amount }))
            const existing = next.find((r) => r.goalId === def.id)
            if (existing) existing.amount = roundMoney(existing.amount + part)
            else next.push({ goalId: def.id, amount: part })
            await this.repo.replaceInvestmentRows(inv.id, next)
            moved += part
        }
        await this.applyDeltas(new Map([[def.id, moved]]), 'auto')
    }

    private async compose(goal: GoalSummary) {
        const bank = sumRows(await this.repo.findGoalInvestmentRows(goal.id))
        const sources = await this.repo.listSources(goal.id)
        return { bank, ...composeManualPart(goal.currentAmount, bank, sources) }
    }

    private async noticeForCuts(userId: string, lead: string, amount: number, cuts: Cut[]): Promise<void> {
        if (cuts.length === 0) return
        await this.repo.createAdjustment(userId, { investmentId: null, message: `${lead} ${this.cutsSentence(cuts)}`, amount })
    }

    // Dinheiro guardado que a pessoa informa pelo nome. Sem reserva escolhida,
    // vai para Guardado. `fromRest` detalha o que já estava no saldo (não soma);
    // sem ele, é dinheiro novo e o saldo da reserva sobe.
    async addSource(userId: string, input: AddSourceInput): Promise<{ id: string }> {
        const amount = roundMoney(input.amount)
        const name = input.name.trim()
        if (!name) throw new AppError('Dê um nome ao que está guardado', 400)
        if (!(amount > 0)) throw new AppError('Informe um valor maior que zero', 400)

        const goal = input.savingsGoalId ? await this.ownedGoal(userId, input.savingsGoalId) : await this.ensureDefault(userId)
        if (input.fromRest) {
            const { rest } = await this.compose(goal)
            if (amount > rest + EPS) throw new AppError(`Só há ${formatBRL(rest)} sem detalhar nesta reserva.`, 400)
        }
        const source = await this.repo.createSource(goal.id, name, amount)
        if (!input.fromRest) await this.applyDeltas(new Map([[goal.id, amount]]), 'auto')
        return { id: source.id }
    }

    async updateSource(userId: string, id: string, input: UpdateSourceInput): Promise<void> {
        const source = await this.repo.findSource(id)
        if (!source || source.userId !== userId) throw new AppError('Fonte não encontrada', 404)
        const goal = await this.ownedGoal(userId, source.savingsGoalId)
        const { sources } = await this.compose(goal)
        const effective = sources.find((s) => s.id === id)?.amount ?? 0

        const newAmount = input.amount === undefined ? effective : roundMoney(input.amount)
        if (!(newAmount >= 0)) throw new AppError('Informe um valor válido', 400)
        const targetGoal = input.savingsGoalId && input.savingsGoalId !== goal.id ? await this.ownedGoal(userId, input.savingsGoalId) : goal
        const moved = targetGoal.id !== goal.id

        if (newAmount === 0) {
            await this.repo.deleteSource(id)
        } else {
            await this.repo.updateSource(id, {
                ...(input.name?.trim() ? { name: input.name.trim() } : {}),
                amount: newAmount,
                ...(moved ? { savingsGoalId: targetGoal.id } : {}),
            })
        }

        const deltas = new Map<string, number>()
        if (moved) {
            deltas.set(goal.id, -effective)
            deltas.set(targetGoal.id, newAmount)
        } else {
            deltas.set(goal.id, roundMoney(newAmount - effective))
        }
        const cuts = await this.applyDeltas(deltas, 'auto')
        const withdrawn = roundMoney(effective - newAmount)
        if (!moved && withdrawn > 0) {
            await this.noticeForCuts(userId, `Você retirou ${formatBRL(withdrawn)} de ${source.name}.`, withdrawn, cuts)
        }
    }

    async deleteSource(userId: string, id: string): Promise<void> {
        await this.updateSource(userId, id, { amount: 0 })
    }

    async listAdjustments(userId: string): Promise<AdjustmentDTO[]> {
        const rows = await this.repo.listAdjustments(userId)
        return rows.map((r) => ({ id: r.id, investmentId: r.investmentId, message: r.message, amount: r.amount, createdAt: r.createdAt.toISOString() }))
    }

    async dismissAdjustment(userId: string, id: string): Promise<void> {
        await this.repo.dismissAdjustment(userId, id)
    }
}
