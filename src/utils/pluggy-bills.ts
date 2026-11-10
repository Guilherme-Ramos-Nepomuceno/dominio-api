// Faturas de cartão vindas da Pluggy (`GET /bills`) → faturas do app.
//
// Fonte da verdade pra "quanto foi a fatura" e "foi paga" é o banco. As
// compras registradas continuam sendo a fonte de "pra onde foi o dinheiro"
// (categoria, plano do mês) — aqui só decidimos em QUAL fatura cada uma cai
// e QUANDO ela deixa de estar pendente.
//
// Observado nos conectores reais (Nubank, Inter, BB via MeuPluggy):
// - datas das faturas chegam como data pura em UTC (2026-11-01T00:00:00Z) —
//   ler sempre os campos UTC, senão no fuso do Brasil vira o dia anterior;
// - `creditCardMetadata.billId` é confiável e liga a compra lançada à fatura;
// - `billForecastDate` NÃO é confiável (no Inter vem um mês adiantado), então
//   compra ainda sem fatura cai pelo dia de fechamento, como sempre foi;
// - a fatura mais recente pode vir com total 0 mesmo tendo compras (fechou
//   mas o banco ainda não consolidou) — total 0 só conta como quitada depois
//   do vencimento.

export const BILL_AMOUNT_TOLERANCE = 0.01
const DAY_MS = 24 * 60 * 60 * 1000

export interface BankBill {
    id: string
    dueDate: Date | string
    billClosingDate?: Date | string | null
    totalAmount: number
    minimumPaymentAmount?: number | null
    payments?: Array<{ amount: number }> | null
}

function toDate(value: Date | string): Date {
    return value instanceof Date ? value : new Date(value)
}

// Data pura (sem hora) em UTC → meia-noite local do mesmo dia — é como o
// resto do app guarda fechamento/vencimento (ver InvoiceService).
export function bankDateToLocal(value: Date | string): Date {
    const d = toDate(value)
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

// Sem data de fechamento (alguns conectores não mandam): estima uma semana
// antes do vencimento, que é o intervalo típico entre os dois.
export function billClosingDate(bill: BankBill): Date {
    if (bill.billClosingDate) return bankDateToLocal(bill.billClosingDate)
    const due = bankDateToLocal(bill.dueDate)
    return new Date(due.getTime() - 7 * DAY_MS)
}

// A fatura do app é identificada pelo mês em que FECHA (compra antes do dia
// de fechamento do mês M cai na fatura M — ver getInvoiceMonth).
export function billInvoiceMonth(bill: BankBill): { year: number; month: number } {
    const closing = billClosingDate(bill)
    return { year: closing.getFullYear(), month: closing.getMonth() + 1 }
}

export function billPaidAmount(bill: BankBill): number {
    return (bill.payments ?? []).reduce((sum, p) => sum + Number(p.amount || 0), 0)
}

// Quitada segundo o banco:
// (a) pagamentos cobrem o total; ou
// (b) uma fatura POSTERIOR foi quitada por (a) — saldo não pago rola pra
//     fatura seguinte, então quitar uma fatura depois quita as anteriores
//     (a lista de pagamentos da Pluggy às vezes registra o pagamento numa
//     fatura vizinha, então só (a) deixaria fatura velha "aberta" pra sempre);
// (c) total zerado E já venceu (antes do vencimento, total 0 pode ser só
//     fatura ainda não consolidada).
export function paidBillIds(bills: BankBill[], now: Date = new Date()): Set<string> {
    const sorted = [...bills].sort((a, b) => toDate(a.dueDate).getTime() - toDate(b.dueDate).getTime())
    const coveredByPayments = (b: BankBill) => Number(b.totalAmount) > BILL_AMOUNT_TOLERANCE && billPaidAmount(b) >= Number(b.totalAmount) - BILL_AMOUNT_TOLERANCE

    const paid = new Set<string>()
    let laterPaid = false
    for (let i = sorted.length - 1; i >= 0; i--) {
        const bill = sorted[i]
        const zeroAndDue = Number(bill.totalAmount) <= BILL_AMOUNT_TOLERANCE && bankDateToLocal(bill.dueDate).getTime() < startOfDay(now).getTime()
        if (coveredByPayments(bill)) laterPaid = true
        if (laterPaid || coveredByPayments(bill) || zeroAndDue) paid.add(bill.id)
    }
    return paid
}

function startOfDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

// Fatura do banco → fatura do app (cartão + ano/mês). Se duas faturas caírem
// no mesmo mês (fechamento que escorrega de 01 pra 31 do mês anterior), a
// mais recente vai pro mês seguinte — senão uma sobrescreveria a outra.
export function assignBillMonths(bills: BankBill[]): Map<string, { year: number; month: number }> {
    const sorted = [...bills].sort((a, b) => billClosingDate(a).getTime() - billClosingDate(b).getTime())
    const used = new Set<string>()
    const result = new Map<string, { year: number; month: number }>()
    for (const bill of sorted) {
        let { year, month } = billInvoiceMonth(bill)
        while (used.has(`${year}-${month}`)) {
            month += 1
            if (month > 12) { month = 1; year += 1 }
        }
        used.add(`${year}-${month}`)
        result.set(bill.id, { year, month })
    }
    return result
}

// Dia de fechamento/vencimento "padrão" do cartão = o da fatura mais recente.
export function latestBillDays(bills: BankBill[]): { closingDay: number; dueDay: number } | null {
    if (bills.length === 0) return null
    const latest = [...bills].sort((a, b) => toDate(b.dueDate).getTime() - toDate(a.dueDate).getTime())[0]
    return { closingDay: billClosingDate(latest).getDate(), dueDay: bankDateToLocal(latest.dueDate).getDate() }
}
