// Categoria de sistema "Estorno" e as regras pra achar a compra estornada.

export const REFUND_CATEGORY = {
    name: 'Estorno',
    type: 'INCOME' as const,
    color: '#14b8a6',
    icon: 'ArrowUUpLeft',
}

// Quanto tempo pra trás procurar a compra estornada.
export const REFUND_LOOKBACK_DAYS = 120

const strip = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Nome que já significa estorno (a categoria que a pessoa criou na mão antes
// da categoria de sistema existir vira ela, em vez de duplicar).
export function isRefundCategoryName(name: string): boolean {
    return ['estorno', 'estornos', 'reembolso', 'reembolsos', 'devolucao', 'devolucoes'].includes(strip(name))
}

// Lançamento de conta que é estorno pelo próprio texto do banco.
export function looksLikeRefundDescription(description: string | null | undefined): boolean {
    const text = strip(description ?? '')
    return /(^|[^a-z])(estorno|estornado|devolucao|reembolso|chargeback)([^a-z]|$)/.test(text)
}

// Chave do comerciante sem as palavras de estorno ("Estorno Amazon" → "amazon").
export function refundMerchantKey(merchantKey: string | null | undefined): string | null {
    if (!merchantKey) return null
    const key = strip(merchantKey)
        .replace(/(^|\s)(estorno|estornado|devolucao|reembolso|credito|de|compra|debito)(?=\s|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    return key.length > 0 ? key : null
}

export interface RefundCandidate {
    id: string
    date: Date
    amount: number
    merchantKey: string | null
    categoryId: string
}

// Escolhe a compra estornada:
// 1. mesmo comerciante — valor igual primeiro, senão a compra mais recente de
//    valor maior ou igual (estorno parcial);
// 2. sem comerciante batendo, valor exato — cada compra serve a um estorno só
//    (dois "ESTORNO DEBITO" de R$ 56 casam com duas compras de R$ 56).
export function pickRefundedPurchase(
    refund: { amount: number; merchantKey: string | null },
    candidates: RefundCandidate[],
    usedByExactAmount: Set<string>,
): RefundCandidate | null {
    const byRecent = [...candidates].sort((a, b) => b.date.getTime() - a.date.getTime())
    const key = refundMerchantKey(refund.merchantKey)
    if (key) {
        const sameMerchant = byRecent.filter((c) => refundMerchantKey(c.merchantKey) === key)
        const exact = sameMerchant.find((c) => Math.abs(c.amount - refund.amount) < 0.01)
        if (exact) return exact
        const larger = sameMerchant.find((c) => c.amount >= refund.amount - 0.01)
        if (larger) return larger
    }
    const exactAmount = byRecent.find((c) => Math.abs(c.amount - refund.amount) < 0.01 && !usedByExactAmount.has(c.id))
    if (exactAmount) {
        usedByExactAmount.add(exactAmount.id)
        return exactAmount
    }
    return null
}
