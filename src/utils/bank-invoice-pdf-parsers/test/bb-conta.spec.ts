import { describe, it, expect } from 'vitest'
import { parseBbConta, isBbConta } from '../bb-conta'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseBbConta', () => {
    it('detects a BB conta extrato by its text markers', () => {
        expect(isBbConta('Extrato de Conta Corrente ... Dia Lote Documento Histórico Valor ... Banco do Brasil')).toBe(true)
        expect(isBbConta('Olá, esta é sua fatura OUROCARD Banco do Brasil')).toBe(false)
    })

    // Linhas exatas capturadas do log real de produção (extractPdfLines rodando
    // contra o PDF de verdade, não uma reconstrução manual) — o rótulo do tipo
    // de lançamento ("Pix - Recebido"...) vem numa linha ANTES da linha de
    // data/valor, e o detalhe ("DD/MM HH:MM nome") às vezes gruda na mesma
    // linha da data/valor, às vezes fica em linha(s) separada(s) depois.
    it('parses real BB conta lines (capturadas do log de extração real): rótulo antes da data, detalhe às vezes colado às vezes separado', () => {
        const input = lines(
            'Extrato de Conta Corrente',
            'Cliente FULANO S SANTOS',
            'Período: 01 a 16/09/2026 Agência: 1234-5 Conta: 98765-4',
            'Lançamentos',
            'Dia Lote Documento Histórico Valor',
            '31/08/2026 Saldo Anterior 388,06 (-)',
            'Cobrança de Juros',
            '01/09/2026 13601 511058916 8,16 (-)',
            'Juros Saldo Devedor Conta',
            'Cobrança de I.O.F.',
            '01/09/2026 13601 391100701 2,29 (-)',
            'IOF Saldo Devedor Conta',
            'Saldo do dia 398,51 (-)',
            'Pix - Recebido',
            '02/09/2026 14397 21236035780542 02/09 12:36 11222333000181 JP ALMEIDA 4.842,72 (+)',
            '02/09/2026 99020 400123400121111 Pagto cartão crédito 2.414,53 (-)',
            'Pix - Enviado',
            '02/09/2026 13105 90201 02/09 13:11 Fulano Silva Santo 443,65 (-)',
            'Pix - Enviado',
            '02/09/2026 13105 90202 02/09 13:13 FULANO SILVA 546,13 (-)',
            'SANTO',
            'Pagamento de Boleto',
            '02/09/2026 13105 90203 225,13 (-)',
            'CONSTRUTORA MODELO LTDA',
            'Saldo do dia 814,77 (+)',
            'Pix - Enviado',
            '03/09/2026 13105 90301 03/09 13:51 FULANO SILVA 232,81 (-)',
            'SANTO',
            'Pix - Enviado',
            '03/09/2026 13105 90302 120,00 (-)',
            '03/09 14:20 MARIA DA SILVA',
            'Saldo do dia 461,96 (+)',
            'Pix - Enviado',
            '04/09/2026 13105 90401 92,23 (-)',
            '04/09 07:54 RECEITA FEDERAL',
            'Pix - Enviado',
            '04/09/2026 13105 90402 04/09 07:55 FULANO SILVA 324,83 (-)',
            'SANTO',
            'Saldo do dia 44,90 (+)',
            'Compra com Cartão',
            '08/09/2026 99008 145004 44,90 (-)',
            '08/09 12:30 DM*helphbomaxcom',
            'Saldo do dia 0,00 (+)',
            '16/09/2026 S A L D O 400,00 (-)',
            'Informações Adicionais',
            'Data de Debito de Juros 01/10/2026',
        )

        const result = parseBbConta(input)

        expect(result.some((t) => t.rawDescription.includes('Saldo Anterior'))).toBe(false)
        expect(result.some((t) => t.rawDescription.includes('S A L D O'))).toBe(false)

        const juros = result.find((t) => t.rawDescription.includes('Cobrança de Juros'))!
        expect(juros.type).toBe('EXPENSE')
        expect(juros.amount).toBe(8.16)
        expect(juros.rawDescription).toContain('Juros Saldo Devedor Conta')
        expect(juros.date.getDate()).toBe(1)
        expect(juros.date.getMonth()).toBe(8) // setembro

        const iof = result.find((t) => t.rawDescription.includes('Cobrança de I.O.F.'))!
        expect(iof.amount).toBe(2.29)
        expect(iof.rawDescription).toContain('IOF Saldo Devedor Conta')

        const pixRecebido = result.find((t) => t.amount === 4842.72)!
        expect(pixRecebido.type).toBe('INCOME')
        expect(pixRecebido.rawDescription).toContain('Pix - Recebido')
        expect(pixRecebido.rawDescription).toContain('JP ALMEIDA')
        // "02/09 12:36" é só o horário — não pode vazar pro título.
        expect(pixRecebido.rawDescription).not.toMatch(/\d{2}\/\d{2}/)
        expect(pixRecebido.rawDescription).not.toContain('12:36')

        // "Pagto cartão crédito" não pode ficar colado com o rótulo da
        // transação SEGUINTE ("Pix - Enviado") — esse era o bug relatado.
        const pagtoCartao = result.find((t) => t.amount === 2414.53)!
        expect(pagtoCartao.type).toBe('EXPENSE')
        expect(pagtoCartao.rawDescription).toBe('Pagto cartão crédito')
        expect(pagtoCartao.rawDescription).not.toContain('Pix')

        const pixEnviado1 = result.find((t) => t.amount === 443.65)!
        expect(pixEnviado1.type).toBe('EXPENSE')
        expect(pixEnviado1.rawDescription).toContain('Pix - Enviado')
        expect(pixEnviado1.rawDescription).toContain('Fulano Silva Santo')
        expect(pixEnviado1.rawDescription).not.toMatch(/\d{2}\/\d{2}/)

        // Nome quebrado em 2 linhas ("FULANO SILVA" + "SANTO" na linha
        // seguinte) precisa continuar reconhecido como a MESMA transação.
        const pixEnviado2 = result.find((t) => t.amount === 546.13)!
        expect(pixEnviado2.rawDescription).toContain('Pix - Enviado')
        expect(pixEnviado2.rawDescription).toContain('FULANO SILVA SANTO')

        const boleto = result.find((t) => t.amount === 225.13)!
        expect(boleto.rawDescription).toContain('Pagamento de Boleto')
        expect(boleto.rawDescription).toContain('CONSTRUTORA MODELO LTDA')

        // Detalhe ("03/09 14:20 MARIA DA SILVA") em linha SEPARADA da linha
        // de data/valor (não colado) também precisa ter o horário removido.
        const pixMaria = result.find((t) => t.amount === 120)!
        expect(pixMaria.rawDescription).toContain('Pix - Enviado')
        expect(pixMaria.rawDescription).toContain('MARIA DA SILVA')
        expect(pixMaria.rawDescription).not.toContain('14:20')

        const compraCartao = result.find((t) => t.amount === 44.9)!
        expect(compraCartao.rawDescription).toContain('Compra com Cartão')
        expect(compraCartao.rawDescription).toContain('DM*helphbomaxcom')
        expect(compraCartao.rawDescription).not.toContain('12:30')
    })
})
