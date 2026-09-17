import { describe, it, expect } from 'vitest'
import { parseNubankFatura, isNubankFatura } from '../nubank'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseNubankFatura', () => {
    it('detects a Nubank fatura by its text markers', () => {
        expect(isNubankFatura('Nu Pagamentos S.A. CNPJ 18.236.120/0001-58 ... fatura')).toBe(true)
        expect(isNubankFatura('Banco do Brasil')).toBe(false)
    })

    it('parses real Nubank fatura lines, stopping at Pagamentos e Financiamentos', () => {
        const input = lines(
            'Data de vencimento: 08 SET 2026',
            'F Santos R$ 333,07',
            '06 AGO •••• 4321 Ifd*Subwaycrist8f5489c R$ 44,98',
            '16 AGO •••• 4321 Wellhub Fulano Silva R$ 69,99',
            '31 AGO •••• 4321 Amazonia R$ 30,00',
            'Pagamentos e Financiamentos -R$ 413,19',
            '05 AGO Pagamento em 05 AGO −R$ 523,77',
            '01 AGO Parcelamento de Fatura - Parcela 5/6',
            'R$ 110,58',
        )

        const result = parseNubankFatura(input)

        expect(result).toHaveLength(3)
        expect(result.every((t) => t.type === 'EXPENSE')).toBe(true)

        const subway = result.find((t) => t.rawDescription.includes('Subwaycrist'))!
        expect(subway.amount).toBe(44.98)
        expect(subway.date.getFullYear()).toBe(2026)
        expect(subway.date.getMonth()).toBe(7) // agosto

        // Nada da secao "Pagamentos e Financiamentos" deve aparecer.
        expect(result.some((t) => t.rawDescription.includes('Pagamento em'))).toBe(false)
        expect(result.some((t) => t.rawDescription.includes('Parcelamento de Fatura'))).toBe(false)
    })
})
