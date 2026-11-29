// Modo demo (PRD-002, seção 5.9): o casal fictício Ana e Bruno, com três meses
// de histórico montados a partir de HOJE, para a semana e o mês estarem sempre
// "vivos". Lógica pura: só descreve os dados (sem ids nem banco); quem grava é
// o DemoRepository, e o plano do mês passa pelo PlanService (as mesmas regras
// do app de verdade). Tudo determinístico: o mesmo dia gera os mesmos dados.
import { todayInSaoPaulo } from './plan-period'

export type DemoAccount = 'ana' | 'bruno' | 'couple'

export interface DemoCard {
    key: string
    account: DemoAccount
    name: string
    bankName: string
    lastDigits: string
    hasCredit: boolean
    hasDebit: boolean
    kind: 'CARD' | 'CHECKING'
    color: string
    limit?: number
    closingDate?: number
    dueDate?: number
}

export interface DemoInvoice {
    card: string
    year: number
    month: number
    closingDate: Date
    dueDate: Date
}

export interface DemoTransaction {
    key: string
    parentKey?: string
    account: DemoAccount
    description: string
    amount: number
    type: 'INCOME' | 'EXPENSE'
    date: Date
    // Nome da categoria padrão (DEFAULT_CATEGORIES); null = caixa "A classificar".
    category: string | null
    card: string
    paymentMethod: 'CREDIT' | 'DEBIT' | null
    status: 'PAID' | 'PENDING'
    recurrence: 'MONTHLY' | 'NONE'
    installments?: number
    currentInstallment?: number
    // Fatura em que a compra no crédito cai (só no crédito).
    invoice?: { year: number; month: number }
}

// Reserva no modelo do PRD-001: grupo (quando mexo nesse dinheiro?), sem
// cartão, e as fontes manuais de onde o dinheiro está (a composição do saldo).
export interface DemoSavings {
    account: DemoAccount
    name: string
    kind: 'SEGURANCA' | 'PLANEJADO' | 'FUTURO'
    icon: string
    targetAmount: number
    currentAmount: number
    sources: Array<{ name: string; amount: number }>
}

export interface DemoGoal {
    account: DemoAccount
    name: string
    icon: string
    targetAmount: number
    deadline: Date
    allocations: Array<{ savings: string; amount: number }>
}

export interface DemoWish {
    account: DemoAccount
    year: number
    month: number
    name: string
    estimatedAmount: number
    priority: number
    category: string
}

export interface DemoPlan {
    account: DemoAccount
    year: number
    month: number
    // Variável planejado por categoria (nome), além do comprometido.
    planned: Record<string, number>
    close: boolean
}

export interface DemoData {
    today: Date
    people: Record<DemoAccount, { name: string }>
    familyName: string
    coupleSplitMode: 'TOGETHER' | 'PROPORTIONAL' | 'HALF'
    cards: DemoCard[]
    invoices: DemoInvoice[]
    transactions: DemoTransaction[]
    savings: DemoSavings[]
    goals: DemoGoal[]
    wishes: DemoWish[]
    plans: DemoPlan[]
}

export const DEMO_FAMILY_NAME = 'Ana e Bruno (demo)'

// Meio-dia local: longe da virada do dia em qualquer fuso do servidor.
const at = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12)

function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
    const d = new Date(year, month - 1 + delta, 1)
    return { year: d.getFullYear(), month: d.getMonth() + 1 }
}

function lastDay(year: number, month: number): number {
    return new Date(year, month, 0).getDate()
}

// Datas da fatura de um mês: mesma regra do InvoiceService.getOrCreateInvoiceForCard
// (vencimento menor ou igual ao fechamento é no mês depois do fechamento).
function invoiceDates(year: number, month: number, closingDay: number, dueDay: number) {
    return {
        closingDate: new Date(year, month - 1, closingDay),
        dueDate: dueDay > closingDay ? new Date(year, month - 1, dueDay) : new Date(year, month, dueDay),
    }
}

// Em que fatura cai uma compra: mesma regra do InvoiceService.resolveInvoiceForDate
// (no dia do fechamento ou depois, vai para a fatura do mês seguinte).
export function invoiceFor(date: Date, closingDay: number, dueDay: number): { year: number; month: number; closingDate: Date; dueDate: Date } {
    const year = date.getFullYear()
    const month = date.getMonth() + 1
    const own = invoiceDates(year, month, closingDay, dueDay)
    if (date < own.closingDate) return { year, month, ...own }
    const next = addMonths(year, month, 1)
    return { ...next, ...invoiceDates(next.year, next.month, closingDay, dueDay) }
}

export function buildDemoData(now: Date = new Date()): DemoData {
    const today = todayInSaoPaulo(now)
    const cur = { year: today.getFullYear(), month: today.getMonth() + 1 }
    const prev = addMonths(cur.year, cur.month, -1)
    const prev2 = addMonths(cur.year, cur.month, -2)
    const todayDay = today.getDate()
    const endOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59)

    const cards: DemoCard[] = [
        { key: 'ana-conta', account: 'ana', name: 'Conta Nubank', bankName: 'nubank', lastDigits: '4821', hasCredit: false, hasDebit: true, kind: 'CHECKING', color: '#820ad1' },
        { key: 'ana-credito', account: 'ana', name: 'Nubank Ultravioleta', bankName: 'nubank', lastDigits: '9034', hasCredit: true, hasDebit: false, kind: 'CARD', color: '#3d0066', limit: 9000, closingDate: 25, dueDate: 5 },
        { key: 'ana-dinheiro', account: 'ana', name: 'Dinheiro', bankName: 'cash', lastDigits: '0000', hasCredit: false, hasDebit: true, kind: 'CHECKING', color: '#22c55e' },
        { key: 'bruno-conta', account: 'bruno', name: 'Conta Inter', bankName: 'inter', lastDigits: '7710', hasCredit: false, hasDebit: true, kind: 'CHECKING', color: '#ff7a00' },
        { key: 'bruno-credito', account: 'bruno', name: 'Inter Black', bankName: 'inter', lastDigits: '5528', hasCredit: true, hasDebit: false, kind: 'CARD', color: '#1f1f1f', limit: 6000, closingDate: 3, dueDate: 10 },
        { key: 'bruno-dinheiro', account: 'bruno', name: 'Dinheiro', bankName: 'cash', lastDigits: '0000', hasCredit: false, hasDebit: true, kind: 'CHECKING', color: '#22c55e' },
        { key: 'casal-conta', account: 'couple', name: 'Conta conjunta', bankName: 'itau', lastDigits: '3306', hasCredit: false, hasDebit: true, kind: 'CHECKING', color: '#ec7000' },
    ]
    const cardByKey = new Map(cards.map((c) => [c.key, c]))

    const transactions: DemoTransaction[] = []
    let seq = 0
    const push = (t: Omit<DemoTransaction, 'key' | 'status' | 'invoice' | 'paymentMethod'> & { key?: string; status?: 'PAID' | 'PENDING' }): DemoTransaction => {
        const card = cardByKey.get(t.card)!
        const credit = card.hasCredit && t.type === 'EXPENSE'
        let invoice: DemoTransaction['invoice']
        let status: 'PAID' | 'PENDING'
        if (credit) {
            const inv = invoiceFor(t.date, card.closingDate!, card.dueDate!)
            invoice = { year: inv.year, month: inv.month }
            // Fatura já vencida = paga; a aberta (ou a próxima) segue pendente.
            status = t.status ?? (inv.dueDate < today ? 'PAID' : 'PENDING')
        } else {
            status = t.status ?? (t.date <= endOfToday ? 'PAID' : 'PENDING')
        }
        const row: DemoTransaction = { ...t, key: t.key ?? `t${++seq}`, status, invoice, paymentMethod: credit ? 'CREDIT' : card.hasDebit ? 'DEBIT' : null }
        transactions.push(row)
        return row
    }

    // Só o que já aconteceu: no mês atual, até hoje.
    const happened = (m: { year: number; month: number }, day: number) =>
        m.year === cur.year && m.month === cur.month ? day <= todayDay : true
    const months = [prev2, prev, cur]

    // Recorrência como o app grava: a primeira + 12 ocorrências ligadas a ela.
    const monthly = (base: Omit<DemoTransaction, 'key' | 'status' | 'invoice' | 'paymentMethod' | 'date' | 'recurrence'>, day: number) => {
        const head = push({ ...base, date: at(prev2.year, prev2.month, Math.min(day, lastDay(prev2.year, prev2.month))), recurrence: 'MONTHLY' })
        for (let i = 1; i <= 12; i++) {
            const m = addMonths(prev2.year, prev2.month, i)
            push({ ...base, date: at(m.year, m.month, Math.min(day, lastDay(m.year, m.month))), recurrence: 'MONTHLY', parentKey: head.key })
        }
    }

    // --- Ana ---
    monthly({ account: 'ana', description: 'Salário', amount: 6800, type: 'INCOME', category: 'Salário', card: 'ana-conta' }, 5)
    monthly({ account: 'ana', description: 'Investimento mensal', amount: 500, type: 'EXPENSE', category: 'Investimento', card: 'ana-conta' }, 6)
    monthly({ account: 'ana', description: 'Academia', amount: 129.9, type: 'EXPENSE', category: 'Saúde', card: 'ana-conta' }, 10)
    monthly({ account: 'ana', description: 'Spotify', amount: 21.9, type: 'EXPENSE', category: 'Assinaturas', card: 'ana-credito' }, 12)
    monthly({ account: 'ana', description: 'Plano de celular', amount: 59.9, type: 'EXPENSE', category: 'Contas da casa', card: 'ana-conta' }, 15)

    // Compra parcelada como o app grava: uma linha por parcela, todas ligadas à 1ª.
    const notebookDay = 14
    const first = push({ account: 'ana', description: 'Notebook', amount: 360, type: 'EXPENSE', date: at(prev2.year, prev2.month, notebookDay), category: 'Compras', card: 'ana-credito', recurrence: 'NONE', installments: 10, currentInstallment: 1 })
    for (let i = 1; i < 10; i++) {
        const m = addMonths(prev2.year, prev2.month, i)
        push({ account: 'ana', description: 'Notebook', amount: 360, type: 'EXPENSE', date: at(m.year, m.month, notebookDay), category: 'Compras', card: 'ana-credito', recurrence: 'NONE', installments: 10, currentInstallment: i + 1, parentKey: first.key })
    }

    // Variável do dia a dia: padrão fixo por semana do mês (determinístico).
    const anaWeekly: Array<{ day: number; description: string; amount: number; category: string; card: string }> = [
        { day: 2, description: 'iFood', amount: 68.4, category: 'Restaurantes e delivery', card: 'ana-credito' },
        { day: 3, description: 'Uber', amount: 23.7, category: 'Transporte', card: 'ana-credito' },
        { day: 6, description: 'Padaria Real', amount: 18.5, category: 'Mercado', card: 'ana-conta' },
        { day: 8, description: 'Cinemark', amount: 64, category: 'Lazer', card: 'ana-credito' },
        { day: 9, description: 'Uber', amount: 19.9, category: 'Transporte', card: 'ana-credito' },
        { day: 11, description: 'Restaurante Lá em Casa', amount: 92, category: 'Restaurantes e delivery', card: 'ana-credito' },
        { day: 13, description: 'Farmácia São João', amount: 47.3, category: 'Saúde', card: 'ana-conta' },
        { day: 16, description: 'iFood', amount: 54.9, category: 'Restaurantes e delivery', card: 'ana-credito' },
        { day: 17, description: 'Renner', amount: 189.9, category: 'Compras', card: 'ana-credito' },
        { day: 19, description: 'Uber', amount: 27.4, category: 'Transporte', card: 'ana-credito' },
        { day: 21, description: 'Bar do Zé', amount: 86, category: 'Lazer', card: 'ana-credito' },
        { day: 23, description: 'Hortifruti', amount: 42.8, category: 'Mercado', card: 'ana-conta' },
        { day: 24, description: 'iFood', amount: 61.2, category: 'Restaurantes e delivery', card: 'ana-credito' },
        { day: 26, description: 'Livraria Cultura', amount: 79.9, category: 'Lazer', card: 'ana-credito' },
        { day: 27, description: 'Uber', amount: 31.5, category: 'Transporte', card: 'ana-credito' },
    ]
    for (const m of months) {
        for (const item of anaWeekly) {
            if (item.day > lastDay(m.year, m.month) || !happened(m, item.day)) continue
            // Mês atual: lançamentos dos últimos 3 dias ficam sem categoria (caixa "A classificar").
            const recent = m.year === cur.year && m.month === cur.month && todayDay - item.day < 3
            push({ account: 'ana', description: item.description, amount: item.amount, type: 'EXPENSE', date: at(m.year, m.month, item.day), category: recent ? null : item.category, card: item.card, recurrence: 'NONE' })
        }
    }
    // Sempre há o que classificar, mesmo no começo do mês.
    const inboxDays = [0, 1].map((back) => Math.max(1, todayDay - back))
    push({ account: 'ana', description: 'PIX JOAO P SILVA', amount: 45, type: 'EXPENSE', date: at(cur.year, cur.month, inboxDays[0]), category: null, card: 'ana-conta', recurrence: 'NONE' })
    push({ account: 'ana', description: 'PAG*LOJAEXEMPLO', amount: 132.4, type: 'EXPENSE', date: at(cur.year, cur.month, inboxDays[1]), category: null, card: 'ana-credito', recurrence: 'NONE' })

    // --- Bruno ---
    monthly({ account: 'bruno', description: 'Salário', amount: 5200, type: 'INCOME', category: 'Salário', card: 'bruno-conta' }, 5)
    monthly({ account: 'bruno', description: 'Netflix', amount: 44.9, type: 'EXPENSE', category: 'Assinaturas', card: 'bruno-credito' }, 8)
    monthly({ account: 'bruno', description: 'Financiamento do carro', amount: 890, type: 'EXPENSE', category: 'Transporte', card: 'bruno-conta' }, 20)
    const brunoWeekly: Array<{ day: number; description: string; amount: number; category: string; card: string }> = [
        { day: 4, description: 'Posto Shell', amount: 210, category: 'Transporte', card: 'bruno-credito' },
        { day: 9, description: 'Burger King', amount: 48.9, category: 'Restaurantes e delivery', card: 'bruno-credito' },
        { day: 14, description: 'Steam', amount: 59.9, category: 'Lazer', card: 'bruno-credito' },
        { day: 18, description: 'Posto Shell', amount: 195, category: 'Transporte', card: 'bruno-credito' },
        { day: 22, description: 'Barbearia', amount: 55, category: 'Compras', card: 'bruno-conta' },
    ]
    for (const m of months) {
        for (const item of brunoWeekly) {
            if (item.day > lastDay(m.year, m.month) || !happened(m, item.day)) continue
            push({ account: 'bruno', description: item.description, amount: item.amount, type: 'EXPENSE', date: at(m.year, m.month, item.day), category: item.category, card: item.card, recurrence: 'NONE' })
        }
    }

    // --- Conta do casal: as contas da casa, pagas da conta conjunta ---
    monthly({ account: 'couple', description: 'Aluguel', amount: 2800, type: 'EXPENSE', category: 'Moradia', card: 'casal-conta' }, 10)
    monthly({ account: 'couple', description: 'Condomínio', amount: 620, type: 'EXPENSE', category: 'Moradia', card: 'casal-conta' }, 10)
    monthly({ account: 'couple', description: 'Internet Vivo Fibra', amount: 119.9, type: 'EXPENSE', category: 'Contas da casa', card: 'casal-conta' }, 15)
    for (const m of months) {
        const items: Array<{ day: number; description: string; amount: number; category: string }> = [
            { day: 7, description: 'Enel (luz)', amount: 186.4, category: 'Contas da casa' },
            { day: 3, description: 'Pão de Açúcar', amount: 412.6, category: 'Mercado' },
            { day: 17, description: 'Assaí Atacadista', amount: 538.2, category: 'Mercado' },
            { day: 25, description: 'Jantar de sábado', amount: 164, category: 'Restaurantes e delivery' },
        ]
        for (const item of items) {
            if (!happened(m, item.day)) continue
            push({ account: 'couple', description: item.description, amount: item.amount, type: 'EXPENSE', date: at(m.year, m.month, item.day), category: item.category, card: 'casal-conta', recurrence: 'NONE' })
        }
        // O que cada um põe na conjunta para as contas da casa.
        if (happened(m, 5)) {
            push({ account: 'couple', description: 'Depósito da Ana', amount: 2600, type: 'INCOME', date: at(m.year, m.month, 5), category: 'Transferência', card: 'casal-conta', recurrence: 'NONE' })
            push({ account: 'couple', description: 'Depósito do Bruno', amount: 2000, type: 'INCOME', date: at(m.year, m.month, 5), category: 'Transferência', card: 'casal-conta', recurrence: 'NONE' })
        }
    }

    // Faturas de todas as compras no crédito (o app as cria sob demanda).
    const invoiceKeys = new Map<string, DemoInvoice>()
    for (const t of transactions) {
        if (!t.invoice) continue
        const key = `${t.card}:${t.invoice.year}-${t.invoice.month}`
        if (invoiceKeys.has(key)) continue
        const card = cardByKey.get(t.card)!
        invoiceKeys.set(key, { card: t.card, ...t.invoice, ...invoiceDates(t.invoice.year, t.invoice.month, card.closingDate!, card.dueDate!) })
    }

    const savings: DemoSavings[] = [
        { account: 'ana', name: 'Reserva de emergência', kind: 'SEGURANCA', icon: 'Lifebuoy', targetAmount: 20000, currentAmount: 12400, sources: [{ name: 'Tesouro Selic', amount: 8000 }, { name: 'CDB Nubank', amount: 4400 }] },
        { account: 'ana', name: 'Viagem', kind: 'PLANEJADO', icon: 'AirplaneTilt', targetAmount: 0, currentAmount: 3200, sources: [{ name: 'Caixinha Nubank', amount: 3200 }] },
        { account: 'couple', name: 'Casa nova', kind: 'FUTURO', icon: 'House', targetAmount: 0, currentAmount: 7800, sources: [{ name: 'CDB Itaú', amount: 7800 }] },
    ]
    const goals: DemoGoal[] = [
        { account: 'ana', name: 'Viagem para Lisboa', icon: 'AirplaneTilt', targetAmount: 15000, deadline: at(cur.year + 1, 6, 1), allocations: [{ savings: 'Viagem', amount: 3200 }] },
    ]
    const wishes: DemoWish[] = [
        { account: 'ana', ...cur, name: 'Fone com cancelamento de ruído', estimatedAmount: 900, priority: 1, category: 'Compras' },
        { account: 'ana', ...cur, name: 'Tênis de corrida', estimatedAmount: 450, priority: 2, category: 'Compras' },
    ]
    // Mercado perto do limite no mês atual, para o alerta aparecer.
    const anaPlanned = { Mercado: 140, 'Restaurantes e delivery': 420, Transporte: 160, Lazer: 320, Compras: 300, Saúde: 80 }
    const plans: DemoPlan[] = [
        { account: 'ana', ...prev, planned: anaPlanned, close: true },
        { account: 'ana', ...cur, planned: anaPlanned, close: false },
        { account: 'couple', ...cur, planned: { Mercado: 1000, 'Restaurantes e delivery': 250, 'Contas da casa': 200 }, close: false },
    ]

    return {
        today,
        people: { ana: { name: 'Ana' }, bruno: { name: 'Bruno' }, couple: { name: 'Ana e Bruno' } },
        familyName: DEMO_FAMILY_NAME,
        coupleSplitMode: 'PROPORTIONAL',
        cards,
        invoices: [...invoiceKeys.values()],
        transactions,
        savings,
        goals,
        wishes,
        plans,
    }
}
