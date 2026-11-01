import { normalizeName } from './category-groups'

// Dicionário de comerciantes brasileiros comuns → nome canônico de categoria.
// É a última fonte de sugestão (DICTIONARY, confiança baixa): só entra quando
// a conta não tem histórico nenhum daquele comerciante. A categoria sugerida
// é uma da PRÓPRIA conta, achada pelo nome (com sinônimos) — sem categoria
// correspondente, não há sugestão (nunca cria categoria).

export type CanonicalCategory =
    | 'Assinaturas'
    | 'Delivery'
    | 'Transporte'
    | 'Mercado'
    | 'Saúde'
    | 'Combustível'
    | 'Compras'
    | 'Academia'
    | 'Contas'

// Padrões testados contra o merchantKey (já normalizado: minúsculo, sem
// acento, sem loja/cidade). Nomes curtos/ambíguos ("oi", "tim", "99",
// "extra", "light") só casam no começo da chave, pra "oi" não pegar
// "oiapoque" nem "extra" pegar "papelaria extra".
const ENTRIES: Array<[RegExp, CanonicalCategory]> = [
    // Assinaturas / streaming
    [/\bnetflix\b/, 'Assinaturas'],
    [/\bspotify\b/, 'Assinaturas'],
    [/\bamazon ?prime\b|\bprime ?video\b/, 'Assinaturas'],
    [/\bdisney ?(plus|\+)?\b/, 'Assinaturas'],
    [/\bglobo ?play\b/, 'Assinaturas'],
    [/\bhbo ?max\b|^max\b/, 'Assinaturas'],
    [/\bparamount\b/, 'Assinaturas'],
    [/\bdeezer\b/, 'Assinaturas'],
    [/\byoutube ?(premium|music)?\b|\bgoogle ?youtube\b/, 'Assinaturas'],
    [/\bapple ?(com ?bill|music|tv|one)\b|\bitunes\b|\bicloud\b/, 'Assinaturas'],
    [/\bgoogle ?(one|storage|play)\b/, 'Assinaturas'],
    [/\bcrunchyroll\b/, 'Assinaturas'],
    [/\bstar ?plus\b/, 'Assinaturas'],
    [/\bmicrosoft ?(365|office)?\b|\bxbox\b/, 'Assinaturas'],
    [/\bplaystation\b|\bpsn\b/, 'Assinaturas'],
    [/\bchatgpt\b|\bopenai\b/, 'Assinaturas'],
    [/\bcanva\b/, 'Assinaturas'],
    [/\bdropbox\b/, 'Assinaturas'],
    // Delivery
    [/\bifood\b/, 'Delivery'],
    [/\brappi\b/, 'Delivery'],
    [/\buber ?eats\b/, 'Delivery'],
    [/\bze ?delivery\b/, 'Delivery'],
    [/\baiqfome\b/, 'Delivery'],
    [/\bjames ?delivery\b/, 'Delivery'],
    // Transporte (aplicativo, transporte público, pedágio)
    [/^uber\b(?! ?eats)/, 'Transporte'],
    [/^99\b|\b99 ?(app|pop|taxi|tecnologia)\b/, 'Transporte'],
    [/\bcabify\b/, 'Transporte'],
    [/\bindriver\b/, 'Transporte'],
    [/\bsem ?parar\b|\bconectcar\b|\bveloe\b/, 'Transporte'],
    [/\bbilhete ?unico\b|\bmetro\b|\bcptm\b/, 'Transporte'],
    [/\bestapar\b|\bzona ?azul\b/, 'Transporte'],
    // Mercado
    [/\bcarrefour\b/, 'Mercado'],
    [/\bpao ?de ?acucar\b|\bgpa\b/, 'Mercado'],
    [/\bassai\b/, 'Mercado'],
    [/\batacadao\b/, 'Mercado'],
    [/^extra\b|\b(hiper|mercado|super) ?extra\b/, 'Mercado'],
    [/\bdia ?(supermercado|brasil)\b/, 'Mercado'],
    [/\bsams ?club\b/, 'Mercado'],
    [/\bmakro\b/, 'Mercado'],
    [/\bbig ?bompreco\b|\bbompreco\b/, 'Mercado'],
    [/\bsavegnago\b|\bzaffari\b|\bsonda\b|\bhirota\b|\bmambo\b|\bst ?marche\b|\boba ?hortifruti\b/, 'Mercado'],
    [/\bguanabara\b|\bprezunic\b|\bmundial\b|\bangeloni\b|\bcondor\b|\bmuffato\b/, 'Mercado'],
    // Saúde / farmácia
    [/\bdrogasil\b/, 'Saúde'],
    [/\bdroga ?raia\b|\braia ?drogasil\b/, 'Saúde'],
    [/\bpague ?menos\b/, 'Saúde'],
    [/\bdrogaria ?sao ?paulo\b|\bdrogarias? ?pacheco\b|\bpanvel\b|\bnissei\b|\bdrogal\b|\bextrafarma\b/, 'Saúde'],
    [/\bfarmacia\b|\bdrogaria\b/, 'Saúde'],
    // Combustível
    [/\bshell\b/, 'Combustível'],
    [/\bipiranga\b/, 'Combustível'],
    [/\bpetrobras\b|\bposto ?br\b|\bbr ?mania\b|\bvibra\b/, 'Combustível'],
    [/\bauto ?posto\b|^posto\b/, 'Combustível'],
    [/\bale ?combustiveis\b/, 'Combustível'],
    // Compras
    [/\brenner\b/, 'Compras'],
    [/\briachuelo\b/, 'Compras'],
    [/\bc ?& ?a\b|^c ?e ?a\b|^cea\b/, 'Compras'],
    [/\bmercado ?livre\b|\bmercadolivre\b|\bmeli\b/, 'Compras'],
    [/\bshopee\b/, 'Compras'],
    [/\bamazon\b(?! ?prime)/, 'Compras'],
    [/\bmagalu\b|\bmagazine ?luiza\b/, 'Compras'],
    [/\baliexpress\b|\bshein\b|\btemu\b/, 'Compras'],
    [/\bamericanas\b|\bsubmarino\b|\bcasas ?bahia\b|\bponto ?frio\b/, 'Compras'],
    [/\bcentauro\b|\bnetshoes\b|\bdecathlon\b/, 'Compras'],
    [/\bzara\b|\bhering\b|\bmarisa\b|\bpernambucanas\b/, 'Compras'],
    [/\bkabum\b|\bfast ?shop\b/, 'Compras'],
    // Academia
    [/\bsmart ?fit\b/, 'Academia'],
    [/\bbluefit\b|\bselfit\b|\bbodytech\b|\bbio ?ritmo\b/, 'Academia'],
    [/\bwellhub\b|\bgympass\b|\btotalpass\b/, 'Academia'],
    // Contas (telefonia, energia, água, gás)
    [/^claro\b|\bclaro ?(sa|net|movel|celular)\b/, 'Contas'],
    [/^vivo\b|\btelefonica\b/, 'Contas'],
    [/^tim\b|\btim ?(sa|celular)\b/, 'Contas'],
    [/^oi\b|\boi ?(fibra|movel|sa)\b/, 'Contas'],
    [/\bnet ?servicos\b|\bsky\b/, 'Contas'],
    [/\benel\b/, 'Contas'],
    [/\bsabesp\b|\bcedae\b|\bcopasa\b|\bsanepar\b|\bembasa\b|\bcompesa\b|\bcorsan\b/, 'Contas'],
    [/\bcemig\b/, 'Contas'],
    [/\bcopel\b/, 'Contas'],
    [/^light\b|\blight ?(sa|servicos)\b/, 'Contas'],
    [/\bcpfl\b|\bcelesc\b|\bcoelba\b|\bequatorial\b|\bneoenergia\b|\benergisa\b/, 'Contas'],
    [/\bcomgas\b|\bnaturgy\b/, 'Contas'],
]

export function lookupMerchantCategory(merchantKey: string | null | undefined): CanonicalCategory | null {
    if (!merchantKey) return null
    const key = merchantKey.toLowerCase()
    for (const [pattern, canonical] of ENTRIES) {
        if (pattern.test(key)) return canonical
    }
    return null
}

// Nomes (normalizados) que contam como "a mesma categoria" na conta, em ordem
// de preferência — o primeiro que existir vence. Ex: sem "Delivery", vai pra
// "Alimentação"; sem "Assinaturas", vai pra "Lazer".
export const CANONICAL_SYNONYMS: Record<CanonicalCategory, string[]> = {
    Assinaturas: ['assinaturas', 'assinatura', 'streaming', 'servicos digitais', 'lazer', 'entretenimento'],
    Delivery: ['delivery', 'ifood', 'restaurantes', 'restaurante', 'alimentacao', 'comida', 'lanches'],
    Transporte: ['transporte', 'mobilidade', 'uber', 'taxi'],
    Mercado: ['mercado', 'supermercado', 'alimentacao', 'compras do mes'],
    'Saúde': ['saude', 'farmacia', 'remedios'],
    'Combustível': ['combustivel', 'gasolina', 'posto', 'transporte', 'carro'],
    Compras: ['compras', 'shopping', 'vestuario', 'roupas'],
    Academia: ['academia', 'esporte', 'esportes', 'saude'],
    Contas: ['contas', 'contas da casa', 'moradia', 'casa', 'utilidades'],
}

// Acha, entre as categorias da conta, a primeira que bate com algum dos nomes
// (igual ao nome normalizado, ou uma das palavras dele: "Contas da casa"
// casa com "contas").
export function findCategoryByNames<T extends { id: string; name: string; type: string; excludedFromTotals?: boolean | null }>(
    categories: T[],
    names: string[],
    type: 'INCOME' | 'EXPENSE' = 'EXPENSE',
): T | null {
    const usable = categories.filter((c) => c.type === type && !c.excludedFromTotals)
    const normalized = usable.map((c) => ({ category: c, name: normalizeName(c.name) }))
    for (const wanted of names) {
        const exact = normalized.find((n) => n.name === wanted)
        if (exact) return exact.category
        const partial = normalized.find((n) => !wanted.includes(' ') && n.name.split(' ').includes(wanted))
        if (partial) return partial.category
    }
    return null
}
