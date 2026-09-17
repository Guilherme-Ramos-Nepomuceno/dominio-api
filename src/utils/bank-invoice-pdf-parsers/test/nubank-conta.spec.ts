import { describe, it, expect } from 'vitest'
import { parseNubankConta, isNubankConta } from '../nubank-conta'
import { PdfLine } from '../../pdf-text-extractor'

function lines(...texts: string[]): PdfLine[] {
    return texts.map((text, i) => ({ page: 1, y: i, text }))
}

describe('parseNubankConta', () => {
    it('detects a Nubank conta extrato by its text markers', () => {
        expect(isNubankConta('NU PAGAMENTOS S.A. ... Movimentações ... nubank.com.br')).toBe(true)
        expect(isNubankConta('NU PAGAMENTOS S.A. ... Fatura ... nubank.com.br')).toBe(false)
        expect(isNubankConta('Banco do Brasil fatura')).toBe(false)
    })

    it('parses real Nubank conta lines: transações de linha única, seções de total e Pix espalhado em várias linhas', () => {
        const input = lines(
            'NU PAGAMENTOS S.A. Movimentações da conta',
            '28 JAN 2026 Total de entradas + 100,00',
            'Crédito em conta 100,00',
            'Total de saídas - 72,90',
            'Compra no débito LOJA RUA DAS FLORES 22,90',
            'Compra no débito AUTO POSTO SAN REMO 50,00',
            '29 JAN 2026 Total de entradas + 70,00',
            'Crédito em conta 50,00',
            'Crédito em conta 20,00',
            'Total de saídas - 91,18',
            'Transferência enviada pelo Pix MARIA DA SILVA - •••.333.444-•• - BCO',
            'SANTANDER (BRASIL) S.A. (0033) Agência: 4321',
            'Conta: 7654321-0',
            '30,00',
            'Compra no débito XOMANO GRILL 20,00',
            'Transferência enviada pelo Pix Maria da Silva - •••.333.444-•• - BCO SANTANDER',
            '(BRASIL) S.A. (0033) Agência: 4321 Conta:',
            '7654321-0',
            '20,00',
            'Compra no débito DROGASIL 4016 21,18',
            '30 JAN 2026 Total de entradas + 75,00',
            'Valor adicionado na conta por cartão de crédito Valor adicionado para Pix no Crédito 30,00',
            'Total de saídas - 30,00',
            'Transferência enviada pelo Pix Maria da Silva - •••.333.444-•• - BCO SANTANDER',
            '(BRASIL) S.A. (0033) Agência: 4321 Conta:',
            '7654321-0',
            '30,00',
        )

        const result = parseNubankConta(input)

        expect(result).toHaveLength(11)

        const creditoEmConta = result.filter((t) => t.rawDescription === 'Crédito em conta')
        expect(creditoEmConta).toHaveLength(3)
        expect(creditoEmConta.every((t) => t.type === 'INCOME')).toBe(true)
        expect(creditoEmConta.map((t) => t.amount).sort((a, b) => a - b)).toEqual([20, 50, 100])

        const drogasil = result.find((t) => t.rawDescription.includes('DROGASIL'))!
        expect(drogasil.type).toBe('EXPENSE')
        expect(drogasil.amount).toBe(21.18)
        expect(drogasil.rawDescription).toBe('DROGASIL 4016')

        const pixTransfers = result.filter((t) => t.rawDescription.startsWith('MARIA DA SILVA') || t.rawDescription.startsWith('Maria da Silva'))
        expect(pixTransfers).toHaveLength(3)
        expect(pixTransfers.every((t) => t.type === 'EXPENSE')).toBe(true)
        expect(pixTransfers.map((t) => t.amount).sort()).toEqual([20, 30, 30])
        expect(pixTransfers[0].rawDescription).toContain('Agência: 4321')
        expect(pixTransfers[0].rawDescription).toContain('Conta: 7654321-0')

        const valorAdicionado = result.find((t) => t.rawDescription.includes('Valor adicionado'))!
        expect(valorAdicionado.type).toBe('INCOME')
        expect(valorAdicionado.amount).toBe(30)

        const day28 = result.find((t) => t.rawDescription === 'LOJA RUA DAS FLORES')!
        expect(day28.date.getDate()).toBe(28)
        expect(day28.date.getMonth()).toBe(0) // janeiro
        expect(day28.date.getFullYear()).toBe(2026)
    })

    it('não confunde números de agência/conta no meio da descrição com o valor da transação', () => {
        const input = lines(
            '15 FEV 2026 Total de entradas + 0,00',
            'Total de saídas - 45,00',
            'Transferência enviada pelo Pix FULANO DE TAL - •••.111.222-•• - BCO TESTE',
            '(BRASIL) S.A. (9999) Agência: 1234 Conta:',
            '5678',
            '45,00',
        )

        const result = parseNubankConta(input)

        expect(result).toHaveLength(1)
        expect(result[0].amount).toBe(45)
        expect(result[0].rawDescription).toContain('Agência: 1234')
        expect(result[0].rawDescription).toContain('5678')
    })
})
