import { describe, it, expect } from 'vitest'
import { parseBbFatura, isBbFatura } from '../bb'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseBbFatura', () => {
    it('detects a BB fatura by its text markers', () => {
        expect(isBbFatura('OUROCARD FACIL VISA Final 1111 ... bb.com.br')).toBe(true)
        expect(isBbFatura('Nubank fatura setembro')).toBe(false)
    })

    it('parses real BB fatura lines, skipping payments and saldo anterior, keeping category context', () => {
        const input = lines(
            'Fatura fechada em 03/09/2026',
            'Fulano S Santos (Cartão 1111)',
            'Data Descrição País Valor',
            ' SALDO FATURA ANTERIOR BR R$ 2.313,66',
            ' Pagamentos/Créditos',
            '05/08 PGTO. CASH AG. 1234 000123400 200 BR R$ -2.313,66',
            '02/09 PGTO. CASH AG. 1234 000123400 200 BR R$ -2.414,53',
            ' Educação',
            '12/08 KIWIFY BALNEARIO CAM BR R$ 37,00',
            ' Lazer',
            '12/08 CINEMA SHOPPING CENTRO BALNEARIO CAM BR R$ 96,00',
            ' Compras parceladas',
            '15/05 AMAZONMKTPLC* PARC 04/09 SANTO ANDRE BR R$ 64,29',
            '07/07 GOL LINHAS A* PARC 02/02 SAO PAULO BR R$ 115,95',
        )

        const result = parseBbFatura(input)

        // Pagamentos/Créditos e SALDO FATURA ANTERIOR nunca entram.
        expect(result.some((t) => t.rawDescription.includes('PGTO. CASH'))).toBe(false)
        expect(result.some((t) => t.rawDescription.includes('SALDO FATURA'))).toBe(false)

        expect(result).toHaveLength(4)

        const kiwify = result.find((t) => t.rawDescription.startsWith('KIWIFY'))!
        expect(kiwify.amount).toBe(37)
        expect(kiwify.type).toBe('EXPENSE')
        expect(kiwify.date.getMonth()).toBe(7) // agosto (0-indexed)
        expect(kiwify.date.getFullYear()).toBe(2026)

        const amazon = result.find((t) => t.rawDescription.includes('AMAZONMKTPLC'))!
        expect(amazon.cleanDescription).toBe('AMAZONMKTPLC* SANTO ANDRE')
        expect(amazon.currentInstallment).toBe(4)
        expect(amazon.installments).toBe(9)
        expect(amazon.amount).toBe(64.29)

        const gol = result.find((t) => t.rawDescription.includes('GOL LINHAS'))!
        expect(gol.currentInstallment).toBe(2)
        expect(gol.installments).toBe(2)
    })

    it('produces stable externalIds across repeated parses of the same content (dedup)', () => {
        const input = lines(' Educação', '12/08 KIWIFY BALNEARIO CAM BR R$ 37,00')
        const first = parseBbFatura(input)
        const second = parseBbFatura(input)
        expect(first[0].externalId).toBe(second[0].externalId)
    })
})
