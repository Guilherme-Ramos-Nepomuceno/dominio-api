import { describe, it, expect } from 'vitest'
import { parseSantanderConta, isSantanderConta } from '../santander-conta'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseSantanderConta', () => {
    it('detects a Santander conta extrato by its text markers', () => {
        expect(isSantanderConta('EXTRATO CONSOLIDADO INTELIGENTE agosto/2026 ... Conta Corrente Movimentação')).toBe(true)
        expect(isSantanderConta('BANCO SANTANDER (BRASIL) S.A. ... esta é a fatura do seu cartão')).toBe(false)
    })

    it('parses real Santander conta lines: data real embutida na descrição, valor às vezes colado no fim da linha, ignora tabela de saldos por período', () => {
        const input = lines(
            'EXTRATO CONSOLIDADO INTELIGENTE',
            'agosto/2026',
            'Conta Corrente',
            'Movimentação',
            'Data Descrição Nº Documento Movimento (R$) Saldo (R$)',
            'SALDO EM 31/07',
            '481,04-',
            // A data "externa" (03/08) só marca a troca de dia na tabela — a
            // data real do lançamento vem embutida na linha que aparece
            // DEPOIS do valor, junto com o nome de quem recebeu/pagou.
            '03/08 DEBITO VISA ELECTRON BRASIL',
            '124764 10,00-',
            '01/08 JoaoCarlosDaSi',
            'DEBITO VISA ELECTRON BRASIL',
            '022064 13,99-',
            '01/08 PIZZARIA DO BAIRRO',
            'IOF IMPOSTO OPERACOES FINANCEIRAS',
            'PERIODO: 01/07 A 31/07/26',
            '- 0,76-',
            '05/08 PIX RECEBIDO - 6,30 663,89-',
            'Bytedance Brasil Tecnolog',
            '06/08 CREDITO DE SALARIO 010806 1.610,50',
            'CNPJ 012345678000190',
            'PAGAMENTO CARTAO CREDITO BCE 085134 568,14-',
            'PIX ENVIADO TELEFONICA BRASIL S A - 100,76-',
            'PIX ENVIADO - 277,00- 0,71',
            'Fulano Silva Santo',
            'Saldos por Período',
            'Dia Saldo de Conta Corrente',
            '03 663,60- 0,00 0,00 0,00 0,07 0,00 663,60-',
        )

        const result = parseSantanderConta(input)

        expect(result).toHaveLength(8)

        // A data real (dentro da descrição) prevalece sobre a data "externa"
        // que só marca o início do grupo do dia.
        const marco = result.find((t) => t.rawDescription.includes('JoaoCarlosDaSi'))!
        expect(marco.date.getDate()).toBe(1)
        expect(marco.date.getMonth()).toBe(7) // agosto
        expect(marco.date.getFullYear()).toBe(2026)
        expect(marco.type).toBe('EXPENSE')
        expect(marco.amount).toBe(10)

        const iof = result.find((t) => t.rawDescription.includes('IOF IMPOSTO'))!
        expect(iof.type).toBe('EXPENSE')
        expect(iof.amount).toBe(0.76)
        // A referência de período (01/07 a 31/07) não deve virar a data da
        // transação — continua usando a última data real válida (01/08).
        expect(iof.date.getMonth()).toBe(7)

        const pixRecebido = result.find((t) => t.rawDescription.includes('Bytedance'))!
        expect(pixRecebido.type).toBe('INCOME')
        expect(pixRecebido.amount).toBe(6.3)

        const salario = result.find((t) => t.rawDescription.includes('CREDITO DE SALARIO'))!
        expect(salario.type).toBe('INCOME')
        expect(salario.amount).toBe(1610.5)

        const pagtoCartao = result.find((t) => t.rawDescription.includes('PAGAMENTO CARTAO CREDITO'))!
        expect(pagtoCartao.type).toBe('EXPENSE')
        expect(pagtoCartao.amount).toBe(568.14)

        const pixTelefonica = result.find((t) => t.rawDescription.includes('TELEFONICA'))!
        expect(pixTelefonica.type).toBe('EXPENSE')
        expect(pixTelefonica.amount).toBe(100.76)

        const pixGuilherme = result.find((t) => t.rawDescription.includes('Fulano Silva'))!
        expect(pixGuilherme.type).toBe('EXPENSE')
        expect(pixGuilherme.amount).toBe(277)

        // Nada da tabela "Saldos por Período" (não são lançamentos) deve
        // aparecer como transação.
        expect(result.some((t) => t.amount === 663.6)).toBe(false)
    })
})
