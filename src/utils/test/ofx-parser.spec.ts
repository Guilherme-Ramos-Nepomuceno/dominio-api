import { describe, it, expect } from 'vitest'
import { parseOfxTransactions } from '../ofx-parser'

function ofxHeader() {
    return [
        'OFXHEADER:100',
        'DATA:OFXSGML',
        'VERSION:102',
        'SECURITY:NONE',
        'ENCODING:USASCII',
        'CHARSET:1252',
        'COMPRESSION:NONE',
        'OLDFILEUID:NONE',
        'NEWFILEUID:NONE',
        '',
    ].join('\n')
}

function signon() {
    return [
        '<SIGNONMSGSRSV1>',
        '<SONRS>',
        '<STATUS>',
        '<CODE>0',
        '<SEVERITY>INFO',
        '</STATUS>',
        '<DTSERVER>20260909120000',
        '<LANGUAGE>POR',
        '</SONRS>',
        '</SIGNONMSGSRSV1>',
    ].join('\n')
}

describe('parseOfxTransactions', () => {
    it('parses a credit card invoice OFX (CREDITCARDMSGSRSV1)', () => {
        const ofx = [
            ofxHeader(),
            '<OFX>',
            signon(),
            '<CREDITCARDMSGSRSV1>',
            '<CCSTMTTRNRS>',
            '<TRNUID>1',
            '<STATUS><CODE>0<SEVERITY>INFO</STATUS>',
            '<CCSTMTRS>',
            '<CURDEF>BRL',
            '<CCACCTFROM><ACCTID>1234567890</CCACCTFROM>',
            '<BANKTRANLIST>',
            '<DTSTART>20260901120000',
            '<DTEND>20260930120000',
            '<STMTTRN>',
            '<TRNTYPE>DEBIT',
            '<DTPOSTED>20260905120000',
            '<TRNAMT>-89.90',
            '<FITID>CCFIT001',
            '<NAME>Farmacia Teste',
            '</STMTTRN>',
            '</BANKTRANLIST>',
            '<LEDGERBAL><BALAMT>-89.90<DTASOF>20260930120000</LEDGERBAL>',
            '</CCSTMTRS>',
            '</CCSTMTTRNRS>',
            '</CREDITCARDMSGSRSV1>',
            '</OFX>',
        ].join('\n')

        const result = parseOfxTransactions(ofx)

        expect(result).toHaveLength(1)
        expect(result[0].externalId).toBe('CCFIT001')
        expect(result[0].amount).toBe(89.9)
        expect(result[0].type).toBe('EXPENSE')
        expect(result[0].rawDescription).toBe('Farmacia Teste')
    })

    it('parses a checking account statement OFX (BANKMSGSRSV1) — conta corrente', () => {
        const ofx = [
            ofxHeader(),
            '<OFX>',
            signon(),
            '<BANKMSGSRSV1>',
            '<STMTTRNRS>',
            '<TRNUID>1',
            '<STATUS><CODE>0<SEVERITY>INFO</STATUS>',
            '<STMTRS>',
            '<CURDEF>BRL',
            '<BANKACCTFROM><BANKID>1234<ACCTID>567890<ACCTTYPE>CHECKING</BANKACCTFROM>',
            '<BANKTRANLIST>',
            '<DTSTART>20260901120000',
            '<DTEND>20260930120000',
            '<STMTTRN>',
            '<TRNTYPE>DEBIT',
            '<DTPOSTED>20260905120000',
            '<TRNAMT>-150.00',
            '<FITID>CONTAFIT001',
            '<NAME>Compra no debito',
            '</STMTTRN>',
            '<STMTTRN>',
            '<TRNTYPE>CREDIT',
            '<DTPOSTED>20260910120000',
            '<TRNAMT>300.00',
            '<FITID>CONTAFIT002',
            '<NAME>Pix recebido',
            '</STMTTRN>',
            '</BANKTRANLIST>',
            '<LEDGERBAL><BALAMT>150.00<DTASOF>20260930120000</LEDGERBAL>',
            '</STMTRS>',
            '</STMTTRNRS>',
            '</BANKMSGSRSV1>',
            '</OFX>',
        ].join('\n')

        const result = parseOfxTransactions(ofx)

        expect(result).toHaveLength(2)

        const expense = result.find((t) => t.externalId === 'CONTAFIT001')!
        expect(expense.type).toBe('EXPENSE')
        expect(expense.amount).toBe(150)
        expect(expense.rawDescription).toBe('Compra no debito')

        const income = result.find((t) => t.externalId === 'CONTAFIT002')!
        expect(income.type).toBe('INCOME')
        expect(income.amount).toBe(300)
    })

    it('throws a clear error when no recognizable transaction list exists', () => {
        const ofx = [ofxHeader(), '<OFX>', signon(), '</OFX>'].join('\n')
        expect(() => parseOfxTransactions(ofx)).toThrow(/nenhuma transação/i)
    })
})
