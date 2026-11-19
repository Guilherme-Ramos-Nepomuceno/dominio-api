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
    // Quanto deste investimento é de cada reserva (a soma é o saldo). Sem direcionar, fica em Guardado.
    allocations: { savingsGoalId: string; name: string; amount: number }[]
}

export interface IPluggyInvestmentUseCase {
    syncInvestments(userId: string, client: PluggyClient, items: { id: string; pluggyItemId: string }[]): Promise<number>
    // Faz as reservas baterem com o que o banco mostra hoje (ver SavingsCompositionService.reconcile).
    refreshLinkedGoals(userId: string): Promise<void>
    // Só os investimentos com saldo positivo e não resgatados.
    list(userId: string): Promise<PluggyInvestmentDTO[]>
    // Ligação antiga (investimento inteiro numa reserva). `null` manda tudo para Guardado.
    // A divisão por partes é feita em PUT /pluggy/investments/:id/allocations.
    linkToSavingsGoal(userId: string, investmentId: string, savingsGoalId: string | null): Promise<PluggyInvestmentDTO>
}
