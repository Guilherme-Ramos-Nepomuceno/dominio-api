import { describe, it, expect } from 'vitest'
import { directSyncConfirmableIds, DirectSyncRow } from '../direct-sync'

function row(id: string, overrides: Partial<DirectSyncRow> = {}): DirectSyncRow {
    return {
        id,
        type: 'EXPENSE',
        amount: 50,
        date: new Date('2026-11-05T12:00:00Z'),
        cardId: 'nubank',
        matchedInvoiceCardId: null,
        invoicePaymentDecision: null,
        matchedManualTransactionId: null,
        duplicateDecision: null,
        matchedTransferCardId: null,
        ...overrides,
    }
}

describe('directSyncConfirmableIds', () => {
    it('lançamento comum entra direto, com ou sem categoria', () => {
        expect(directSyncConfirmableIds([row('a'), row('b')])).toEqual(['a', 'b'])
    })

    it('pagamento de fatura sem resposta fica na revisão; respondido entra', () => {
        const rows = [
            row('aberta', { matchedInvoiceCardId: 'inter' }),
            row('respondida', { matchedInvoiceCardId: 'inter', invoicePaymentDecision: 'YES' }),
        ]
        expect(directSyncConfirmableIds(rows)).toEqual(['respondida'])
    })

    it('possível duplicata sem resposta fica na revisão; respondida entra', () => {
        const rows = [
            row('aberta', { matchedManualTransactionId: 'tx-1' }),
            row('respondida', { matchedManualTransactionId: 'tx-1', duplicateDecision: 'NO' }),
        ]
        expect(directSyncConfirmableIds(rows)).toEqual(['respondida'])
    })

    it('transferência com as duas pontas na fila entra junto', () => {
        const rows = [
            row('saida', { type: 'EXPENSE', cardId: 'nubank', matchedTransferCardId: 'inter' }),
            row('entrada', { type: 'INCOME', cardId: 'inter', date: new Date('2026-11-06T09:00:00Z') }),
        ]
        expect(directSyncConfirmableIds(rows)).toEqual(['saida', 'entrada'])
    })

    it('transferência sem a outra ponta fica na revisão (precisa da ponta espelhada)', () => {
        const rows = [
            row('so-saida', { matchedTransferCardId: 'conta-da-ana' }),
            row('valor-diferente', { matchedTransferCardId: 'inter' }),
            row('entrada-inter', { type: 'INCOME', cardId: 'inter', amount: 49 }),
            row('longe-demais', { matchedTransferCardId: 'bb', date: new Date('2026-11-01T12:00:00Z') }),
            row('entrada-bb', { type: 'INCOME', cardId: 'bb', date: new Date('2026-11-05T12:00:00Z') }),
        ]
        expect(directSyncConfirmableIds(rows)).toEqual(['entrada-inter', 'entrada-bb'])
    })
})
