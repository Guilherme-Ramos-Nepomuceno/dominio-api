// Entrada no lado crédito que é o pagamento da fatura visto de dentro do
// cartão. A categoria da Pluggy nem sempre ajuda: o BB manda "Transfer - Cash"
// pro "PGTO. CASH AG.", o Inter manda "pagamento on line" sem categoria de
// pagamento. Estorno de compra ("Estorno ...") não casa com nada disso.
export function looksLikeCreditCardPaymentEcho(t: { category?: string | null; description?: string | null; descriptionRaw?: string | null }): boolean {
    if ((t.category ?? '').toLowerCase().includes('credit card payment')) return true
    const description = `${t.description ?? ''} ${t.descriptionRaw ?? ''}`.toLowerCase()
    if (description.includes('estorno')) return false
    // "pgto"/"pagto"/"pagamento" como palavra inteira: "pag*steam" (compra) não casa.
    return /(^|[^a-z])(pgto|pagto|pagamento)([^a-z]|$)/.test(description)
}
