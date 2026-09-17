import { describe, it, expect } from 'vitest'
import { parseItauConta, isItauConta } from '../itau'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseItauConta', () => {
    it('detects an Itaú conta extrato by its text markers', () => {
        expect(isItauConta('extrato conta / lançamentos ... acesse itau.com.br')).toBe(true)
        expect(isItauConta('Banco do Brasil fatura')).toBe(false)
    })

    it('parses real Itaú extrato lines, skipping SALDO DO DIA, keeping FATURA PAGA as a real expense', () => {
        const input = lines(
            'data lançamentos valor (R$) saldo (R$)',
            '01/09/2026 SALDO DO DIA 0,00',
            '31/08/2026 SALDO DO DIA 0,00',
            '31/08/2026 FATURA PAGA CARTAO LUIZA -22,98',
            '31/08/2026 PIX TRANSF BELTRAN30/08 22,97',
            '28/07/2026 PIX TRANSF CICLANO28/07 322,88',
            '28/07/2026 FATURA PAGA CARTAO LUIZA -322,88',
            '28/07/2026 SALDO DO DIA 0,01',
            '17/07/2026 SALDO DO DIA 0,01',
        )

        const result = parseItauConta(input)

        expect(result.some((t) => t.rawDescription === 'SALDO DO DIA')).toBe(false)
        expect(result).toHaveLength(4)

        const faturaPaga = result.find((t) => t.rawDescription.includes('FATURA PAGA') && t.amount === 22.98)!
        expect(faturaPaga.type).toBe('EXPENSE')
        expect(faturaPaga.date.getFullYear()).toBe(2026)
        expect(faturaPaga.date.getMonth()).toBe(7) // agosto

        const pixRecebido = result.find((t) => t.rawDescription.includes('PIX TRANSF CICLANO'))!
        expect(pixRecebido.type).toBe('INCOME')
        expect(pixRecebido.amount).toBe(322.88)
    })
})
