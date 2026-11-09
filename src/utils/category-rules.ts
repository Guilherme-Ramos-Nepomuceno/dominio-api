// Escolha da regra (CategoryRule) que vale pra um lançamento: o nome da regra
// aparece no lançamento e, quando a regra tem faixa de valor, o valor está
// dentro dela.
//
// "Aparece" = a chave do comerciante é igual à da regra OU contém a da regra
// como palavras inteiras ("pix recebido jp almeida" contém "jp almeida";
// "jpa almeida" não). O texto também é comparado com a descrição inteira
// normalizada, porque a chave do comerciante às vezes fica só com um pedaço
// (o que vem depois do "*").
//
// Igual vence contido; entre contidas, a de nome mais longo (mais específica).
// Depois, a mais específica na faixa — faixa com os dois limites > um limite só > sem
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

// 2 = igual, 1 = contido como palavras inteiras, 0 = não casa.
export function ruleKeyMatch(ruleKey: string, texts: Array<string | null | undefined>): 0 | 1 | 2 {
    if (!ruleKey) return 0
    let best: 0 | 1 | 2 = 0
    for (const text of texts) {
        if (!text) continue
        if (text === ruleKey) return 2
        if (` ${text} `.includes(` ${ruleKey} `)) best = 1
    }
    return best
}

export function selectRule<T extends RuleCandidate>(
    rules: T[],
    merchantKey: string | null | undefined,
    amount?: number | null,
    isUsable: (rule: T) => boolean = () => true,
    // Descrição inteira já normalizada (sem a escolha do pedaço do "*").
    fullText?: string | null,
): T | null {
    const texts = [merchantKey, fullText]
    if (!merchantKey && !fullText) return null
    const matching = rules
        .map((rule) => ({ rule, match: ruleKeyMatch(rule.merchantKey, texts) }))
        .filter(({ rule, match }) => match > 0 && ruleMatchesAmount(rule, amount) && isUsable(rule))
    if (matching.length === 0) return null
    return matching.sort(
        (a, b) =>
            b.match - a.match ||
            b.rule.merchantKey.length - a.rule.merchantKey.length ||
            specificity(b.rule) - specificity(a.rule) ||
            width(a.rule) - width(b.rule) ||
            b.rule.createdAt.getTime() - a.rule.createdAt.getTime(),
    )[0].rule
}

// A regra cobre esse comerciante (igual ou contida)?
export function ruleCoversKey(ruleKey: string, merchantKey: string | null | undefined): boolean {
    return ruleKeyMatch(ruleKey, [merchantKey]) > 0
}
