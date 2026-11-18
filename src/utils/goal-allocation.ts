// Regras puras de alocação de reservas em objetivos (ver ADR-031). Sem banco
// e sem Prisma aqui: o serviço junta os números e chama estas funções.

export interface AllocationRow {
    savingsGoalId?: string
    amount: unknown // Prisma.Decimal ou number
}

// Soma em centavos para não arrastar erro de ponto flutuante.
export function sumAmounts(rows: { amount: unknown }[]): number {
    const cents = rows.reduce((total, row) => total + Math.round(Number(row.amount) * 100), 0)
    return cents / 100
}

// Quanto da reserva ainda está livre para ser separado para objetivos.
// Nunca negativo: se o saldo caiu (ex: sync do banco) abaixo do já separado,
// o livre é zero e o excesso aparece para a pessoa, sem bloquear o sync.
export function freeInSavings(savingsBalance: unknown, allocatedElsewhere: number): number {
    const freeCents = Math.round(Number(savingsBalance) * 100) - Math.round(allocatedElsewhere * 100)
    return Math.max(0, freeCents) / 100
}

// Arredonda para centavos. Valor inválido vira NaN e é recusado pelo serviço.
export function roundMoney(value: number): number {
    return Math.round(value * 100) / 100
}

export function formatBRL(value: number): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}
