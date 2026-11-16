// Compara descrições ignorando acento/caixa/pontuação — usado pra achar se um
// lançamento importado do extrato é, na prática, a mesma conta que uma
// pendência já cadastrada (ex: pendência "Wellhub" bate com o texto do banco
// "Wellhub Fulano Silva").
function normalize(text: string): string {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
}

// Evita casar por engano em cima de descrições curtas demais (ex: "Ok", "Net")
// que apareceriam como substring de várias coisas sem relação.
const MIN_MATCH_LENGTH = 4

export function descriptionsLooselyMatch(a: string, b: string): boolean {
    const na = normalize(a)
    const nb = normalize(b)
    if (na.length < MIN_MATCH_LENGTH || nb.length < MIN_MATCH_LENGTH) return false
    return na.includes(nb) || nb.includes(na)
}

export interface PendingCandidate {
    id: string
    description: string
    amount: number
}

// Entre as pendências cujo nome bate com a descrição do extrato, escolhe a de
// valor mais próximo — contas recorrentes variam de mês a mês, mas raramente
// muito.
export function findBestPendingMatch<T extends PendingCandidate>(
    candidates: T[],
    statementDescription: string,
    statementAmount: number,
): T | null {
    const matches = candidates.filter((c) => descriptionsLooselyMatch(c.description, statementDescription))
    if (matches.length === 0) return null

    matches.sort((a, b) => Math.abs(a.amount - statementAmount) - Math.abs(b.amount - statementAmount))
    return matches[0]
}
