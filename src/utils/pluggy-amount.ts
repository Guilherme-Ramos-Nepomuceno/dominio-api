// Valor de uma transação da Pluggy na moeda da conta (reais).
//
// Na Pluggy, `amount` vem na moeda em que a compra foi feita (`currencyCode`):
// uma compra no Chile chega como CLP 52.470. O que o banco cobrou em reais vem
// em `amountInAccountCurrency`. Sem esse campo (compra em reais, ou banco que
// não manda a conversão), vale o `amount` de sempre.
export function pluggyAmountInAccountCurrency(t: { amount?: unknown; amountInAccountCurrency?: unknown; currencyCode?: unknown }): number {
    const converted = Number(t.amountInAccountCurrency)
    const foreign = typeof t.currencyCode === 'string' && t.currencyCode.toUpperCase() !== 'BRL'
    if (foreign && t.amountInAccountCurrency !== null && t.amountInAccountCurrency !== undefined && Number.isFinite(converted)) {
        return converted
    }
    return Number(t.amount)
}

