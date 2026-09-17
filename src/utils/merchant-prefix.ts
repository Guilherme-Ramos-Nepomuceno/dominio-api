// Extrai o prefixo do adquirente/maquininha antes do "*" (ex: "Ifd*Subwaycrist8f5489c"
// -> "Ifd", "AMAZONMKTPLC* SANTO ANDRE" -> "AMAZONMKTPLC"). Esse prefixo costuma ser fixo
// pro mesmo canal de venda mesmo quando o resto da descrição muda a cada compra (nome do
// restaurante, pedido, loja) — então serve pra sugerir categoria mesmo sem repetir a
// descrição exata de uma importação anterior.
export function extractMerchantPrefix(description: string): string | null {
    const idx = description.indexOf('*')
    if (idx < 3) return null

    const prefix = description.slice(0, idx).trim()
    if (prefix.length < 3) return null

    return prefix
}
