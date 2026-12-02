import { describe, it, expect } from 'vitest'
import { cleanTitle, fallbackTitle, shouldRetitle, titlePrompt, TITLE_MAX_CHARS } from '../conversation-title'

describe('título da conversa', () => {
    it('limpa aspas, markdown, prefixo "Título:" e ponto final', () => {
        expect(cleanTitle('"Gastos com mercado."')).toBe('Gastos com mercado')
        expect(cleanTitle('**Título:** Plano de dezembro')).toBe('Plano de dezembro')
        expect(cleanTitle('Título: “Fatura do Nubank”')).toBe('Fatura do Nubank')
        expect(cleanTitle('\n\nReserva de emergência\nOutra linha')).toBe('Reserva de emergência')
    })

    it('vazio não serve; longo é cortado com reticências', () => {
        expect(cleanTitle('   \n ')).toBeNull()
        expect(cleanTitle('"".')).toBeNull()
        const long = cleanTitle('a'.repeat(200))!
        expect(long.length).toBe(TITLE_MAX_CHARS)
        expect(long.endsWith('…')).toBe(true)
    })

    it('refaz só nas 3 primeiras mensagens', () => {
        expect([0, 1, 2, 3, 4].map(shouldRetitle)).toEqual([false, true, true, true, false])
    })

    it('o prompt traz a conversa com quem falou, sem itens vazios e com limite de tamanho', () => {
        const prompt = titlePrompt([
            { role: 'user', text: 'quanto gastei com ifood?' },
            { role: 'assistant', text: '' },
            { role: 'assistant', text: 'R$ 230 em novembro.' },
        ])
        expect(prompt).toContain('Pessoa: quanto gastei com ifood?\nAssistente: R$ 230 em novembro.')
        const huge = titlePrompt(Array.from({ length: 50 }, () => ({ role: 'user' as const, text: 'x'.repeat(1000) })))
        expect(huge.length).toBeLessThan(5000)
    })

    it('título provisório é o começo da primeira mensagem', () => {
        expect(fallbackTitle('  oi  ')).toBe('oi')
        expect(fallbackTitle('b'.repeat(100))).toHaveLength(60)
    })
})
