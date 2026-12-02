// Título da conversa do assistente, como nos chats de IA: a própria IA da
// pessoa resume o assunto em poucas palavras. Até o resumo chegar (ou se ele
// falhar), vale o começo da primeira mensagem.

// Refaz o título nas primeiras mensagens: uma conversa que começa com "oi"
// só mostra o assunto de verdade depois.
export const TITLE_TURNS = 3
export const TITLE_MAX_CHARS = 60

const ITEM_MAX_CHARS = 600
const PROMPT_MAX_CHARS = 4000

export const TITLE_SYSTEM =
    'Você dá títulos a conversas de um app de finanças pessoais. Responda só com o título: ' +
    'em português, de 2 a 6 palavras, sem aspas, sem emoji e sem ponto final.'

export function fallbackTitle(firstMessage: string): string {
    return firstMessage.trim().slice(0, TITLE_MAX_CHARS)
}

// Quantas mensagens da pessoa a conversa tem, contando a que acabou de ir.
export function shouldRetitle(userTurns: number): boolean {
    return userTurns >= 1 && userTurns <= TITLE_TURNS
}

export function titlePrompt(items: Array<{ role: 'user' | 'assistant'; text: string }>): string {
    const lines: string[] = []
    let size = 0
    for (const item of items) {
        const text = item.text.trim()
        if (!text) continue
        const line = `${item.role === 'user' ? 'Pessoa' : 'Assistente'}: ${text.slice(0, ITEM_MAX_CHARS)}`
        if (size + line.length > PROMPT_MAX_CHARS) break
        lines.push(line)
        size += line.length
    }
    return `Conversa:\n${lines.join('\n')}\n\nTítulo que resume o assunto:`
}

// Limpa o que o modelo devolveu. null = não serve (vazio), fica o título atual.
export function cleanTitle(raw: string): string | null {
    const firstLine = raw.split('\n').map((line) => line.trim()).find(Boolean) ?? ''
    const strip = (text: string) => text.replace(/^[#*_"'“”‘’`\s]+|[*_"'“”‘’`\s.]+$/g, '')
    const cleaned = strip(strip(firstLine).replace(/^t[ií]tulo\s*[*_]*\s*:\s*[*_]*\s*/i, '')).trim()
    if (!cleaned) return null
    return cleaned.length > TITLE_MAX_CHARS ? `${cleaned.slice(0, TITLE_MAX_CHARS - 1).trimEnd()}…` : cleaned
}
