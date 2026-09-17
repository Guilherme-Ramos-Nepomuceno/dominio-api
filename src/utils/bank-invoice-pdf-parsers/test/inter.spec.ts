import { describe, it, expect } from 'vitest'
import { parseInterFatura, isInterFatura } from '../inter'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseInterFatura', () => {
    it('detects an Inter fatura by its text markers', () => {
        expect(isInterFatura('BANCO INTER S/A CNPJ: 00.416.968\\0001-01')).toBe(true)
        expect(isInterFatura('Banco do Brasil')).toBe(false)
    })

    it('parses real Inter fatura lines, skipping payment rows, keeping installment metadata', () => {
        const input = lines(
            'CARTÃO 5555****1111',
            'Data Movimentação Beneficiário Valor',
            '06 de jul. 2026 PAGAMENTO DE FATURA - + R$ 1.494,61',
            'Total CARTÃO 5555****1111 R$ 0,00',
            'CARTÃO 5555****2222',
            'Data Movimentação Beneficiário Valor',
            '10 de jul. 2026 CHAI POINT - R$ 380,58',
            '11 de jul. 2026 INDITEX BRASIL LTDA (Parcela 01 de 05) - R$ 215,81',
            '24 de jul. 2026 DONA CAETANA RESTAURAN - R$ 26,00',
            'Total CARTÃO 5555****2222 R$ 622,39',
        )

        const result = parseInterFatura(input)

        expect(result.some((t) => t.rawDescription.includes('PAGAMENTO DE FATURA'))).toBe(false)
        expect(result).toHaveLength(3)

        const chaiPoint = result.find((t) => t.rawDescription.includes('CHAI POINT'))!
        expect(chaiPoint.amount).toBe(380.58)
        expect(chaiPoint.type).toBe('EXPENSE')
        expect(chaiPoint.date.getFullYear()).toBe(2026)
        expect(chaiPoint.date.getMonth()).toBe(6) // julho

        const inditex = result.find((t) => t.rawDescription.includes('INDITEX'))!
        expect(inditex.cleanDescription).toBe('INDITEX BRASIL LTDA')
        expect(inditex.currentInstallment).toBe(1)
        expect(inditex.installments).toBe(5)
        expect(inditex.amount).toBe(215.81)
    })
})
