// Grupo da reserva (PRD-001): responde "quando eu mexo nesse dinheiro?".
export const SAVINGS_KINDS = ['SEGURANCA', 'PLANEJADO', 'FUTURO', 'GUARDADO'] as const
export type SavingsKind = (typeof SAVINGS_KINDS)[number]

// Valores gravados antes do PRD-001. A migration não reescreve dados (ADR-024),
// então eles continuam no banco e são lidos como o grupo novo equivalente.
export const LEGACY_SAVINGS_KINDS = ['EMERGENCIA', 'VIAGEM', 'CURTO_PRAZO', 'LONGO_PRAZO', 'OUTRO'] as const

const LEGACY_MAP: Record<string, SavingsKind> = {
    EMERGENCIA: 'SEGURANCA',
    VIAGEM: 'PLANEJADO',
    CURTO_PRAZO: 'PLANEJADO',
    LONGO_PRAZO: 'FUTURO',
    OUTRO: 'GUARDADO',
}

export function normalizeSavingsKind(kind: string | null | undefined): SavingsKind {
    if (!kind) return 'GUARDADO'
    if ((SAVINGS_KINDS as readonly string[]).includes(kind)) return kind as SavingsKind
    return LEGACY_MAP[kind] ?? 'GUARDADO'
}
