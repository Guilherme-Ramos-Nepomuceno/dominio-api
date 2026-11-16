import { PluggyClient } from 'pluggy-sdk'

export interface PluggyInvestmentDTO {
    id: string
    itemId: string
    name: string
    type: string
    subtype: string | null
    issuer: string | null
    // Valor bruto atual no banco (já com rendimento).
    balance: number
    // Quanto foi aplicado; com `balance`, dá o rendimento.
    amountOriginal: number | null
    profit: number | null
    // ACTIVE | PENDING | TOTAL_WITHDRAWAL (resgatado)
    status: string | null
    rate: number | null
    rateType: string | null
    fixedAnnualRate: number | null
    dueDate: string | null
    bankUpdatedAt: string | null
    savingsGoalId: string | null
}

export interface IPluggyInvestmentUseCase {
    syncInvestments(userId: string, client: PluggyClient, items: { id: string; pluggyItemId: string }[]): Promise<number>
    refreshLinkedGoals(userId: string): Promise<void>
    list(userId: string): Promise<PluggyInvestmentDTO[]>
    // `null` desliga: a reserva volta a ser manual, com o último saldo conhecido.
    linkToSavingsGoal(userId: string, investmentId: string, savingsGoalId: string | null): Promise<PluggyInvestmentDTO>
}
