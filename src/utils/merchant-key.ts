import { extractInstallmentInfo } from './installment-parser'

// Chave de comerciante: forma normalizada da descrição do banco que agrupa
// variações do MESMO comerciante (pedido, loja, filial, hash, data, cidade
// mudam a cada compra; o comerciante não). Usada pra sugerir categoria pelo
// que a pessoa já classificou antes ("MERCHANT" no CategorizationService) e
// pra agrupar a caixa de entrada — então errar pra "mais genérico" (juntar
// demais) é pior que errar pra "mais específico": na dúvida, mantém.

// Prefixos de maquininha/intermediador de pagamento antes do "*" — não dizem
// nada sobre o comerciante, só por onde a venda passou. Qualquer prefixo de
// até 3 letras também é tratado assim (ex: "PG", "EC", "DM", "HTM"): códigos
// curtos assim quase sempre são do adquirente, não o nome da loja.
const ACQUIRER_PREFIXES = new Set([
    'pag', 'pg', 'mp', 'ec', 'dm', 'sq', 'pp',
    'paypal', 'pagseguro', 'pagbank', 'mercadopago', 'mercpago', 'sumup',
    'picpay', 'ebanx', 'ebn', 'stone', 'pagarme', 'zoop', 'cielo', 'getnet', 'ton',
])

// Unidades federativas + código de país que costumam vir grudados no fim da
// descrição de compra no cartão ("PADARIA X SAO PAULO BR").
const LOCATION_SUFFIX_TOKENS = new Set([
    'br', 'bra',
    'ac', 'al', 'ap', 'am', 'ba', 'ce', 'df', 'es', 'go', 'ma', 'mt', 'ms', 'mg',
    'pa', 'pb', 'pr', 'pe', 'pi', 'rj', 'rn', 'rs', 'ro', 'rr', 'sc', 'sp', 'se', 'to',
])

// Cidades frequentes no fim da descrição — só remove quando aparecem no FINAL
// e sobra alguma coisa antes (nunca apaga o comerciante inteiro).
const KNOWN_CITIES = [
    'sao paulo', 'rio de janeiro', 'belo horizonte', 'brasilia', 'curitiba', 'porto alegre',
    'salvador', 'fortaleza', 'recife', 'manaus', 'belem', 'goiania', 'campinas', 'guarulhos',
    'sao bernardo do campo', 'sao bernardo', 'santo andre', 'sao caetano do sul', 'osasco',
    'barueri', 'santos', 'niteroi', 'florianopolis', 'vitoria', 'cuiaba', 'campo grande',
    'joao pessoa', 'natal', 'maceio', 'aracaju', 'teresina', 'sao luis', 'londrina',
    'ribeirao preto', 'sorocaba', 'uberlandia', 'contagem', 'joinville', 'jundiai',
    'sao jose dos campos', 'sao jose', 'maringa', 'blumenau', 'caxias do sul',
].map((c) => c.split(' '))

// Ruído comum no começo da descrição do extrato de conta corrente (não do
// cartão) — "Compra no débito - PADARIA X" é a padaria, não "compra".
const LEADING_NOISE = /^(compra (no |com )?(debito|credito|cartao)( via nupay)?|compra cartao)\s*[-:]?\s*/

function stripAccents(text: string): string {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Variações conhecidas do mesmo comerciante, unificadas numa chave só —
// aplicado tanto na descrição inteira quanto no trecho escolhido depois do
// "*" (ex: "PAG*IFOOD").
function applyAliases(text: string): string | null {
    const flat = text.replace(/\*/g, ' ').replace(/\s+/g, ' ').trim()
    if (/^(ifd|ifood)\b/.test(flat) || /^ifood/.test(flat)) return 'ifood'
    if (/^uber\b/.test(flat)) return /\beats\b/.test(flat) ? 'uber eats' : 'uber'
    if (/^ubereats\b/.test(flat)) return 'uber eats'
    return null
}

function hasEnoughLetters(text: string, min = 3): boolean {
    return (text.match(/[a-z]/g) ?? []).length >= min
}

function removeLocationSuffix(tokens: string[]): string[] {
    const result = [...tokens]

    while (result.length > 1 && LOCATION_SUFFIX_TOKENS.has(result[result.length - 1])) result.pop()

    for (const city of KNOWN_CITIES) {
        if (result.length <= city.length) continue
        const tail = result.slice(result.length - city.length)
        if (tail.join(' ') === city.join(' ')) {
            result.splice(result.length - city.length, city.length)
            // UF antes da cidade também é ruído ("... SP SAO PAULO").
            while (result.length > 1 && LOCATION_SUFFIX_TOKENS.has(result[result.length - 1])) result.pop()
            break
        }
    }

    return result
}

// O trecho é só localização ("sao paulo br", "sp")? Acontece quando o
// comerciante vem inteiro antes do "*" e o resto é só a cidade da compra
// (ex: "99*  SAO PAULO  BR").
function isOnlyLocation(text: string): boolean {
    const tokens = text.split(' ').filter(Boolean)
    while (tokens.length > 0 && LOCATION_SUFFIX_TOKENS.has(tokens[tokens.length - 1])) tokens.pop()
    if (tokens.length === 0) return true
    const joined = tokens.join(' ')
    return KNOWN_CITIES.some((city) => city.join(' ') === joined)
}

// Limpa um trecho já em minúsculas/sem acento: domínio, datas, códigos,
// números longos, pontuação, cidade/UF no fim.
function cleanup(text: string): string {
    let s = text
        .replace(/\.(com|net|org)(\.br)?\b/g, ' ')
        .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
        .replace(/\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/g, ' ')
        // Horário ("14:32", "14:32:10") muda a cada lançamento.
        .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
        .replace(/[^a-z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    s = s.replace(LEADING_NOISE, (match) => {
        const rest = s.slice(match.length)
        return hasEnoughLetters(rest) ? '' : match
    })

    const tokens = s
        .split(' ')
        // Hash/pedido grudado no fim do nome ("subwaycrist8f5489c").
        .map((token) => (/[a-z]{3,}/.test(token) ? token.replace(/\d[0-9a-f]{4,}$/, '') : token))
        .filter((token) => {
            if (!token) return false
            // Número de loja/pedido/documento ("drogasil 4016").
            if (/^\d{3,}$/.test(token)) return false
            // Código misto letra+número ("8f5489c", "ab12345").
            const digits = (token.match(/\d/g) ?? []).length
            if (digits >= 3 && /[a-z]/.test(token) && token.length >= 5) return false
            return true
        })

    return removeLocationSuffix(tokens).join(' ').trim()
}

export function normalizeMerchantKey(description: string | null | undefined): string | null {
    if (!description) return null

    const trimmed = description.trim()
    if (!trimmed) return null

    // Marcação de parcela ("LOJA X 03/12") — a mesma compra parcelada tem que
    // cair no mesmo comerciante em todas as parcelas.
    const withoutInstallment = extractInstallmentInfo(trimmed)?.cleanDescription ?? trimmed
    const text = stripAccents(withoutInstallment.toLowerCase())

    const alias = applyAliases(text)
    if (alias) return alias

    let core: string
    const starIndex = text.indexOf('*')
    if (starIndex > 0) {
        const prefix = cleanup(text.slice(0, starIndex))
        const rest = cleanup(text.slice(starIndex + 1))
        const compactPrefix = prefix.replace(/\s/g, '')
        const isAcquirer = ACQUIRER_PREFIXES.has(compactPrefix) || compactPrefix.length <= 3

        // Adquirente: o comerciante é o que vem depois do "*". Senão o próprio
        // prefixo já é o comerciante (ex: "AMAZONMKTPLC* SANTO ANDRE") e o
        // resto é loja/pedido/cidade, que muda a cada compra.
        const restIdentifiesMerchant = hasEnoughLetters(rest) && !isOnlyLocation(rest)
        core = isAcquirer ? (restIdentifiesMerchant ? rest : prefix) : prefix || rest
    } else {
        core = cleanup(text)
    }

    if (!core || !/[a-z0-9]/.test(core)) return null

    return applyAliases(core) ?? core.slice(0, 120)
}
