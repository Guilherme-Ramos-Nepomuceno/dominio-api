import { describe, it, expect } from 'vitest'
import { parseInterConta, isInterConta } from '../inter-conta'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseInterConta', () => {
    it('detects an Inter conta extrato by its text markers', () => {
        expect(isInterConta('Banco Inter ... Saldo disponível: R$ 0,01 ... 13 de Agosto de 2026 Saldo do dia: R$ 0,00')).toBe(true)
        expect(isInterConta('BANCO INTER S/A ... esta é a fatura do seu cartão bancointer.com.br')).toBe(false)
    })

    it('parses real Inter conta lines, usando o sinal do valor pra achar entrada/saída', () => {
        const input = lines(
            'FULANO SILVA SANTOS',
            'CPF/CNPJ: 123.456.789-09, Instituição: Banco Inter, Agência: 0001-9, Conta: 12345678-9',
            'Saldo disponível: R$ 0,01',
            '13 de Agosto de 2026 Saldo do dia: R$ 0,00 Valor Saldo por transação',
            'Pagamento efetuado: "Pagamento fatura cartao Inter" -R$ 622,39 -R$ 622,39',
            'Pix recebido: "Cp :90400888-MARIA DA SILVA" R$ 206,27 -R$ 416,12',
            'Resgate: "CDB POS DI LIQ. BANCO INTER S A" R$ 277,14 -R$ 138,98',
            '3 de Setembro de 2026 Saldo do dia: R$ 0,00',
            'Pagamento efetuado: "Pagamento fatura cartao Inter" -R$ 232,81 -R$ 232,81',
            'Pix recebido: "Cp :00000000-FULANO S SANTOS" R$ 232,81 R$ 0,00',
        )

        const result = parseInterConta(input)

        expect(result).toHaveLength(5)

        const pagamento = result.find((t) => t.amount === 622.39)!
        expect(pagamento.type).toBe('EXPENSE')
        expect(pagamento.rawDescription).toContain('Pagamento fatura cartao Inter')

        const pixRecebido = result.find((t) => t.amount === 206.27)!
        expect(pixRecebido.type).toBe('INCOME')
        expect(pixRecebido.rawDescription).toContain('MARIA DA SILVA')
        expect(pixRecebido.date.getDate()).toBe(13)
        expect(pixRecebido.date.getMonth()).toBe(7) // agosto

        const resgate = result.find((t) => t.amount === 277.14)!
        expect(resgate.type).toBe('INCOME')

        const setembro = result.find((t) => t.amount === 232.81 && t.type === 'INCOME')!
        expect(setembro.date.getMonth()).toBe(8) // setembro
    })
})
