// Cartão de crédito com dia de fechamento: uma compra feita NAQUELE dia ou
// depois já entra na fatura do mês seguinte, não na do mês da compra. Sem
// dia de fechamento cadastrado, a fatura é simplesmente o mês da compra
// (comportamento de antes, mantido pra cartões que não configuraram isso).
export function getInvoiceMonth(date: Date, closingDate?: number | null): { year: number; month: number } {
    let year = date.getFullYear()
    let month = date.getMonth() + 1 // 1-12

    if (closingDate && date.getDate() >= closingDate) {
        month += 1
        if (month > 12) {
            month = 1
            year += 1
        }
    }

    return { year, month }
}
