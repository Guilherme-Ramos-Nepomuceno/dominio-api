// Escolha da regra (CategoryRule) que vale pra um lançamento: mesmo
// comerciante e, quando a regra tem faixa de valor, o valor dentro dela.
// A mais específica vence — faixa com os dois limites > um limite só > sem
// faixa; empate vai pra faixa mais estreita e depois pra mais recente. Assim
// "Amazon até R$ 60 = Assinaturas" convive com "Amazon = Compras".

export interface RuleCandidate {
    id: string
    merchantKey: string
    categoryId: string
    minAmount: number | null
    maxAmount: number | null
    createdAt: Date
}

function specificity(rule: RuleCandidate): number {
    return (rule.minAmount !== null ? 1 : 0) + (rule.maxAmount !== null ? 1 : 0)
}

function width(rule: RuleCandidate): number {
    if (rule.minAmount === null || rule.maxAmount === null) return Infinity
    return rule.maxAmount - rule.minAmount
}

export function ruleMatchesAmount(rule: RuleCandidate, amount: number | null | undefined): boolean {
    if (rule.minAmount === null && rule.maxAmount === null) return true
    // Regra com faixa só vale quando o valor é conhecido.
    if (amount === null || amount === undefined || !Number.isFinite(amount)) return false
    if (rule.minAmount !== null && amount < rule.minAmount) return false
    if (rule.maxAmount !== null && amount > rule.maxAmount) return false
    return true
}

export function selectRule<T extends RuleCandidate>(rules: T[], merchantKey: string | null | undefined, amount?: number | null, isUsable: (rule: T) => boolean = () => true): T | null {
    if (!merchantKey) return null
    const matching = rules.filter((r) => r.merchantKey === merchantKey && ruleMatchesAmount(r, amount) && isUsable(r))
    if (matching.length === 0) return null
    return matching.sort(
        (a, b) => specificity(b) - specificity(a) || width(a) - width(b) || b.createdAt.getTime() - a.createdAt.getTime(),
    )[0]
}
