export interface PdfLine {
    page: number
    y: number
    text: string
}

// pdf.js-extract é ESM puro (com um shim .cjs que devolve uma Promise) — o
// import estático via require (como o projeto compila) não funciona direito
// com esse pacote específico, então carrega dinamicamente aqui dentro.
async function loadPdfExtract() {
    const mod: typeof import('pdf.js-extract') = await import('pdf.js-extract')
    return mod.PDFExtract
}

// Alguns geradores de PDF (ex: extrato do Santander) fragmentam uma mesma
// palavra em vários itens de texto sem espaço entre eles (ex: "CONSOL" + "I"
// + "DADO" pra "CONSOLIDADO"), com um vão de kerning pequeno entre os
// pedaços — bem menor que a largura de um espaço real. Só insere espaço
// entre dois itens quando o vão horizontal é grande o bastante (relativo ao
// tamanho da fonte) pra ser um espaço de verdade, não kerning; espaços reais
// que já vêm como caractere próprio no PDF (glifo " ") continuam intactos
// porque entram no texto do próprio item.
const SPACE_GAP_FACTOR = 0.4

function joinLineItems(items: { str?: string; x: number; width: number; height: number }[]): string {
    let text = ''
    let prevEnd: number | null = null

    for (const item of items) {
        const str = item?.str ?? ''
        if (!str) continue

        if (prevEnd !== null) {
            const gap = item.x - prevEnd
            if (gap > item.height * SPACE_GAP_FACTOR) text += ' '
        }
        text += str
        prevEnd = item.x + item.width
    }

    return text
}

// Algumas faturas (ex: Santander com mais de um titular, ou com o quadro
// "Resumo da Fatura" do lado direito) colocam duas tabelas lado a lado na
// mesma página. Quando uma linha de uma tabela cai na mesma altura de uma
// linha da outra, o agrupamento por y (pageToLines) gruda as duas como se
// fossem uma linha só — trocando o valor de uma compra pelo de um total não
// relacionado. Acha o "corredor" vazio entre as colunas (nenhum texto na
// página inteira cruza essa faixa) pra depois separar de volta cada linha
// que o atravessa. Um vão comum entre campos de uma mesma linha (visto em
// faturas reais: até ~15pt) nunca fica vazio na página inteira, só colunas
// de tabelas diferentes ficam — por isso olhar a página toda, não só uma
// linha, evita falso positivo.
function findColumnGutter(items: { x: number; width: number }[], pageWidth: number): number | null {
    if (pageWidth <= 0) return null

    const covered = new Uint8Array(Math.ceil(pageWidth) + 1)
    for (const item of items) {
        const start = Math.max(0, Math.floor(item.x))
        const end = Math.min(covered.length - 1, Math.ceil(item.x + item.width))
        for (let x = start; x <= end; x++) covered[x] = 1
    }

    // Ignora as margens da página — uma margem larga não é um corredor entre
    // colunas de conteúdo.
    const marginX = Math.floor(pageWidth * 0.15)
    const limitX = Math.ceil(pageWidth * 0.85)

    let bestStart = -1
    let bestWidth = 0
    let i = marginX
    while (i < limitX) {
        if (covered[i]) { i++; continue }
        let j = i
        while (j < limitX && !covered[j]) j++
        if (j - i > bestWidth) { bestWidth = j - i; bestStart = i }
        i = j
    }

    if (bestWidth < 25) return null
    return bestStart + bestWidth / 2
}

// Le o PDF com pdf.js-extract (baseado no motor do PDF.js/Firefox — bem mais
// robusto que alternativas mais antigas como pdf2json) e usa o utilitário
// pageToLines pra juntar fragmentos de texto na mesma linha visual, na ordem
// de leitura — equivalente ao que "pdftotext -layout" produziria.
export async function extractPdfLines(buffer: Buffer): Promise<PdfLine[]> {
    const PDFExtract = await loadPdfExtract()
    const extractor = new PDFExtract()
    const result = await extractor.extractBuffer(buffer, {})

    const lines: PdfLine[] = []
    result.pages.forEach((page, pageIndex) => {
        const gutter = findColumnGutter(page.content, page.info?.width ?? 0)
        const pageLines = PDFExtract.utils.pageToLines(page, 2)

        for (const items of pageLines) {
            const groups = gutter === null
                ? [items]
                : [items.filter((i) => i.x < gutter), items.filter((i) => i.x >= gutter)]

            for (const group of groups) {
                if (group.length === 0) continue
                const text = joinLineItems(group).replace(/\s+/g, ' ').trim()
                if (text) lines.push({ page: pageIndex + 1, y: group[0]?.y ?? 0, text })
            }
        }
    })

    return lines
}

export function linesToText(lines: PdfLine[]): string {
    return lines.map((l) => l.text).join('\n')
}
