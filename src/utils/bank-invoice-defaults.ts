// Valores aproximados/típicos de fechamento e vencimento por banco, usados só
// como sugestão inicial quando o usuário cadastra um cartão de crédito sem
// informar essas datas — o fechamento real varia por conta/perfil, então isso
// é só um ponto de partida editável a qualquer momento (no cartão, ou por
// fatura individual).
export const BANK_INVOICE_DEFAULTS: Record<string, { closingDate: number; dueDate: number }> = {
    nubank: { closingDate: 3, dueDate: 10 },
    inter: { closingDate: 5, dueDate: 12 },
    itau: { closingDate: 1, dueDate: 8 },
    bradesco: { closingDate: 10, dueDate: 17 },
    santander: { closingDate: 7, dueDate: 14 },
    caixa: { closingDate: 20, dueDate: 27 },
    bb: { closingDate: 15, dueDate: 22 },
    alelo: { closingDate: 25, dueDate: 5 },
    other: { closingDate: 5, dueDate: 12 },
}

export function getBankInvoiceDefaults(bankName: string): { closingDate: number; dueDate: number } {
    return BANK_INVOICE_DEFAULTS[bankName] ?? BANK_INVOICE_DEFAULTS.other
}
