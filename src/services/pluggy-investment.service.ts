import { injectable, inject } from 'tsyringe'
import { PluggyClient } from 'pluggy-sdk'
import { PluggyInvestment } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IPluggyRepository, PluggyInvestmentData } from '../types/protocols/pluggy-repository.protocol'
import { ISavingsRepository } from '../types/protocols/savings-repository.protocol'
import { IPluggyInvestmentUseCase, PluggyInvestmentDTO } from '../types/usecases/pluggy-investment.usecase'

const round2 = (value: number) => Math.round(value * 100) / 100

function toNumberOrNull(value: unknown): number | null {
    const n = typeof value === 'string' ? Number(value) : value
    return typeof n === 'number' && Number.isFinite(n) ? n : null
}

function toDateOrNull(value: unknown): Date | null {
    if (!value) return null
    const date = value instanceof Date ? value : new Date(String(value))
    return Number.isNaN(date.getTime()) ? null : date
}

// Resposta crua da Pluggy (Investment) -> o que guardamos. Campos que o banco
// não manda viram null; `balance` é o valor bruto atual (com rendimento).
export function toInvestmentData(raw: any): PluggyInvestmentData {
    return {
        pluggyInvestmentId: String(raw.id),
        name: String(raw.name ?? 'Investimento'),
        type: String(raw.type ?? 'OTHER'),
        subtype: raw.subtype ?? null,
        issuer: raw.issuer ?? null,
        balance: round2(toNumberOrNull(raw.balance) ?? 0),
        amountOriginal: toNumberOrNull(raw.amountOriginal) !== null ? round2(toNumberOrNull(raw.amountOriginal)!) : null,
        status: raw.status ?? null,
        rate: toNumberOrNull(raw.rate),
        rateType: raw.rateType ?? null,
        fixedAnnualRate: toNumberOrNull(raw.fixedAnnualRate),
        dueDate: toDateOrNull(raw.dueDate),
        bankUpdatedAt: toDateOrNull(raw.date),
    }
}

function toDTO(row: PluggyInvestment): PluggyInvestmentDTO {
    const balance = Number(row.balance)
    const amountOriginal = row.amountOriginal === null ? null : Number(row.amountOriginal)
    return {
        id: row.id,
        itemId: row.itemId,
        name: row.name,
        type: row.type,
        subtype: row.subtype,
        issuer: row.issuer,
        balance,
        amountOriginal,
        profit: amountOriginal !== null && row.status === 'ACTIVE' ? round2(balance - amountOriginal) : null,
        status: row.status,
        rate: row.rate,
        rateType: row.rateType,
        fixedAnnualRate: row.fixedAnnualRate,
        dueDate: row.dueDate?.toISOString() ?? null,
        bankUpdatedAt: row.bankUpdatedAt?.toISOString() ?? null,
        savingsGoalId: row.savingsGoalId,
    }
}

// Investimentos do banco (Open Finance) e o vínculo com as reservas. O
// MeuPluggy gratuito entrega o produto INVESTMENTS (conferido em 2026-11-14,
// ver ADR-028).
@injectable()
export class PluggyInvestmentService implements IPluggyInvestmentUseCase {
    constructor(
        @inject(TOKENS.PluggyRepository) private pluggyRepository: IPluggyRepository,
        @inject(TOKENS.SavingsRepository) private savingsRepository: ISavingsRepository,
    ) { }

    // Chamado dentro do sync, com o client já aberto. Um item que falhe não
    // impede os outros; o sync de transações nunca cai por causa disso.
    async syncInvestments(userId: string, client: PluggyClient, items: { id: string; pluggyItemId: string }[]): Promise<number> {
        let count = 0
        for (const item of items) {
            try {
                let page = 1
                let totalPages = 1
                do {
                    const response: any = await client.fetchInvestments(item.pluggyItemId, undefined, { page, pageSize: 100 })
                    for (const raw of response?.results ?? []) {
                        await this.pluggyRepository.upsertInvestment(item.id, toInvestmentData(raw))
                        count++
                    }
                    totalPages = Number(response?.totalPages ?? 1)
                    page++
                } while (page <= totalPages)
            } catch (error: any) {
                console.error(`[pluggy.investments] falha no item ${item.pluggyItemId}:`, error?.message ?? error)
            }
        }
        await this.refreshLinkedGoals(userId)
        return count
    }

    // Reserva ligada a investimentos: saldo = soma do saldo deles no banco.
    async refreshLinkedGoals(userId: string): Promise<void> {
        const goalIds = await this.pluggyRepository.findLinkedSavingsGoalIds(userId)
        if (goalIds.length === 0) return
        const totals = await this.pluggyRepository.sumInvestmentBalanceByGoal(goalIds)
        for (const goalId of goalIds) {
            const goal = await this.savingsRepository.findById(goalId)
            const total = round2(totals.get(goalId) ?? 0)
            if (goal && Number(goal.currentAmount) !== total) {
                await this.savingsRepository.update(goalId, { currentAmount: total })
            }
        }
    }

    async list(userId: string): Promise<PluggyInvestmentDTO[]> {
        const rows = await this.pluggyRepository.findInvestmentsByUserId(userId)
        return rows.map(toDTO)
    }

    async linkToSavingsGoal(userId: string, investmentId: string, savingsGoalId: string | null): Promise<PluggyInvestmentDTO> {
        const investment = await this.pluggyRepository.findInvestmentForUser(userId, investmentId)
        if (!investment) throw new AppError('Investimento não encontrado', 404)

        if (savingsGoalId) {
            const goal = await this.savingsRepository.findById(savingsGoalId)
            // A conexão com o banco é de uma pessoa: só liga em reserva dela.
            if (!goal || goal.userId !== userId) throw new AppError('Reserva não encontrada', 404)
        }

        const updated = await this.pluggyRepository.setInvestmentSavingsGoal(investmentId, savingsGoalId)
        // Desligar o último investimento deixa a reserva com o último saldo
        // conhecido (vira manual de novo); as que continuam ligadas recalculam.
        await this.refreshLinkedGoals(userId)
        return toDTO(updated)
    }
}
