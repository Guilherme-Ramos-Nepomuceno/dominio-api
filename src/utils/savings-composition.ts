// Regras puras da composição das reservas (PRD-001 / ADR-033): como o dinheiro
// de um investimento se divide entre reservas e o que acontece quando o saldo
// muda. Tudo em centavos inteiros; sem banco e sem Prisma.

export interface AllocRow {
    goalId: string
    amount: number // reais; é convertido para centavos aqui dentro
}

const toCents = (value: number) => Math.round(value * 100)
const fromCents = (cents: number) => cents / 100

// Divide `total` centavos na proporção de `weights`, sem perder nem criar
// centavo: o que sobra do arredondamento vai para quem tem a maior fração.
function splitProportional(total: number, weights: number[]): number[] {
    const sum = weights.reduce((a, b) => a + b, 0)
    if (total <= 0 || sum <= 0) return weights.map(() => 0)
    const exact = weights.map((w) => (total * w) / sum)
    const base = exact.map(Math.floor)
    let left = total - base.reduce((a, b) => a + b, 0)
    const order = exact.map((value, index) => ({ index, frac: value - Math.floor(value) })).sort((a, b) => b.frac - a.frac)
    for (const { index } of order) {
        if (left <= 0) break
        base[index] += 1
        left -= 1
    }
    return base
}

// Aplica uma mudança no saldo de um investimento às reservas que o têm.
// - Sobe (rendimento, aporte): distribui na proporção do que cada reserva tem;
//   sem nenhuma reserva ainda, tudo vai para Guardado.
// - Cai (resgate): sai primeiro de Guardado, e o que faltar sai das outras na
//   proporção. Nunca deixa uma reserva negativa. Com `withdrawal` falso (queda
//   pequena de mercado), a queda se divide entre todas na proporção.
// Devolve as linhas novas (inclui as que zeraram; quem chama descarta o zero).
export function distributeDelta(rows: AllocRow[], delta: number, defaultGoalId: string, withdrawal = true): AllocRow[] {
    const cents = toCents(delta)
    const current = rows.map((r) => ({ goalId: r.goalId, cents: toCents(r.amount) }))
    if (cents === 0) return rows.map((r) => ({ ...r }))

    if (cents > 0) {
        if (current.length === 0 || current.every((r) => r.cents === 0)) {
            const target = current.find((r) => r.goalId === defaultGoalId)
            if (target) target.cents += cents
            else current.push({ goalId: defaultGoalId, cents })
            return current.map((r) => ({ goalId: r.goalId, amount: fromCents(r.cents) }))
        }
        const shares = splitProportional(cents, current.map((r) => r.cents))
        return current.map((r, i) => ({ goalId: r.goalId, amount: fromCents(r.cents + shares[i]) }))
    }

    let need = -cents
    // Queda pequena (mercado oscilando) não é resgate: divide entre todas, sem
    // esvaziar Guardado primeiro.
    if (!withdrawal) {
        const shares = splitProportional(Math.min(need, current.reduce((a, r) => a + r.cents, 0)), current.map((r) => r.cents))
        return current.map((r, i) => ({ goalId: r.goalId, amount: fromCents(r.cents - shares[i]) }))
    }
    const fromDefault = current.find((r) => r.goalId === defaultGoalId)
    if (fromDefault) {
        const take = Math.min(fromDefault.cents, need)
        fromDefault.cents -= take
        need -= take
    }
    if (need > 0) {
        const others = current.filter((r) => r.goalId !== defaultGoalId)
        const available = others.reduce((a, r) => a + r.cents, 0)
        const shares = splitProportional(Math.min(need, available), others.map((r) => r.cents))
        others.forEach((r, i) => (r.cents -= shares[i]))
    }
    return current.map((r) => ({ goalId: r.goalId, amount: fromCents(r.cents) }))
}

export interface ObjectiveAllocation {
    goalId: string // objetivo
    amount: number
}

// Quando a reserva fica com saldo menor que o separado para objetivos, o
// livre já é zero: o que falta é cortado dos objetivos na proporção do que
// cada um tem. Devolve só os que mudaram, com o valor antigo e o novo.
export function shrinkObjectiveAllocations(
    balance: number,
    allocations: ObjectiveAllocation[],
): { goalId: string; from: number; to: number }[] {
    const balanceCents = Math.max(0, toCents(balance))
    const cents = allocations.map((a) => toCents(a.amount))
    const total = cents.reduce((a, b) => a + b, 0)
    if (total <= balanceCents) return []
    const target = splitProportional(balanceCents, cents)
    return allocations
        .map((a, i) => ({ goalId: a.goalId, from: a.amount, to: fromCents(Math.min(target[i], cents[i])) }))
        .filter((a) => toCents(a.from) !== toCents(a.to))
}

// Fontes manuais de uma reserva que cabem no saldo: o que sobra do saldo depois
// da parte do banco. Mostra cada fonte até onde o saldo alcança (as mais
// antigas primeiro) e o resto "sem detalhar". Só leitura: nunca grava.
export function composeManualPart(
    balance: number,
    bankTotal: number,
    sources: { id: string; amount: number }[],
): { sources: { id: string; amount: number }[]; rest: number } {
    let room = Math.max(0, toCents(balance) - toCents(bankTotal))
    const shown = sources.map((s) => {
        const amount = Math.min(toCents(s.amount), room)
        room -= amount
        return { id: s.id, amount: fromCents(amount) }
    })
    return { sources: shown, rest: fromCents(room) }
}

export function sumRows(rows: { amount: number }[]): number {
    return fromCents(rows.reduce((a, r) => a + toCents(r.amount), 0))
}

// Um resgate de verdade: o saldo zerou, ou caiu pelo menos 2% e R$ 50. Quedas
// menores são o mercado oscilando e não geram aviso.
export function isLikelyWithdrawal(previousTotal: number, newTotal: number): boolean {
    const drop = toCents(previousTotal) - toCents(newTotal)
    if (drop <= 0) return false
    if (newTotal <= 0) return true
    return drop >= 5000 && drop >= toCents(previousTotal) * 0.02
}
