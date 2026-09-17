import { describe, it, expect } from 'vitest'
import { parseSantanderFatura, isSantanderFatura } from '../santander'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseSantanderFatura', () => {
    it('detects a Santander fatura by its text markers', () => {
        expect(isSantanderFatura('BANCO SANTANDER (BRASIL) S.A. fatura do seu cartão')).toBe(true)
        expect(isSantanderFatura('Banco do Brasil')).toBe(false)
    })

    it('parses real Santander fatura lines: plain rows, installment column, stray icon digits, payment row skipped', () => {
        const input = lines(
            'Vencimento 10/09/2026',
            'Compra Data Descrição Parcela R$ US$',
            '06/08 PAGAMENTO DE FATURA-INTERNET -568,14',
            'Compra Data Descrição Parcela R$ US$',
            '03/08 SCP ESSENCIAL- AGO/26 10,89',
            '31/08 99* 16,67',
            'Compra Data Descrição Parcela R$ US$',
            '3 08/07 LOJAS RENNER FL 329 02/03 53,30',
            'Compra Data Descrição Parcela R$ US$',
            '2 04/08 99* 8,80',
        )

        const result = parseSantanderFatura(input)

        expect(result.some((t) => t.rawDescription.includes('PAGAMENTO DE FATURA'))).toBe(false)
        expect(result).toHaveLength(4)

        const scp = result.find((t) => t.rawDescription.includes('SCP ESSENCIAL'))!
        expect(scp.amount).toBe(10.89)
        expect(scp.currentInstallment).toBeUndefined()

        const renner = result.find((t) => t.rawDescription.includes('LOJAS RENNER'))!
        expect(renner.rawDescription).toBe('LOJAS RENNER FL 329')
        expect(renner.currentInstallment).toBe(2)
        expect(renner.installments).toBe(3)
        expect(renner.amount).toBe(53.3)

        // Digito solto de icone (contactless) antes da data nao vira parcela.
        const nn = result.find((t) => t.rawDescription === '99*' && t.amount === 8.8)!
        expect(nn.currentInstallment).toBeUndefined()
    })
})
