import { describe, it, expect } from 'vitest'
import {
    bankSeriesDismissKey,
    installmentSeriesKey,
    sameInstallmentSeries,
    pairManualWithBank,
    parseCardInstallment,
    projectInstallments,
    type BankCardRow,
    type BankMatchRow,
    type ManualCardRow,
} from '../card-installments'

const d = (iso: string) => new Date(`${iso}T12:00:00`)

// Descrições reais do cartão do Banco do Brasil (Pluggy), fatura de 11/2026.
const row = (over: Partial<BankCardRow> & Pick<BankCardRow, 'description' | 'amount'>): BankCardRow => ({
    id: over.description,
    originalDescription: over.description,
    invoiceYear: 2026,
    invoiceMonth: 11,
    ...over,
})

describe('parseCardInstallment', () => {
    it('acha "PARC nn/mm" no meio da descrição do BB', () => {
        expect(parseCardInstallment('AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR')).toEqual({ base: 'amazonmktplc santo andre br', current: 6, total: 9 })
        expect(parseCardInstallment('GOL LINHAS A* PARC 01/03 SAO PAULO   BR')).toMatchObject({ current: 1, total: 3 })
        expect(parseCardInstallment('Loja X - Parcela 2 de 5')).toMatchObject({ current: 2, total: 5 })
    })

    it('número solto sem "parc" não é parcela (pode ser data)', () => {
        expect(parseCardInstallment('PADARIA 05/09')).toBeNull()
        expect(parseCardInstallment('COMPER 123             VARZEA GRANDE BR')).toBeNull()
    })

    it('mesma compra, parcelas diferentes → mesma série (com centavos de arredondamento)', () => {
        expect(installmentSeriesKey('SEPHORA STORE PARC 01/03 SAO PAULO   BR')).toBe(installmentSeriesKey('SEPHORA STORE PARC 03/03 SAO PAULO   BR'))
        const gol = (n: number, amount: number) => ({ text: `GOL LINHAS A* PARC 0${n}/03 SAO PAULO   BR`, amount })
        expect(sameInstallmentSeries(gol(1, 160.97), gol(2, 160.96))).toBe(true)
        // Duas passagens na mesma loja, valores diferentes: séries diferentes.
        const two = (amount: number) => ({ text: 'GOL LINHAS A* PARC 02/02 SAO PAULO   BR', amount })
        expect(sameInstallmentSeries(two(122.37), two(115.95))).toBe(false)
    })
})

describe('projectInstallments', () => {
    const november = [
        row({ description: 'GOL LINHAS A* PARC 01/03 SAO PAULO   BR', amount: 160.97 }),
        row({ description: 'SEPHORA IBIRA PARC 01/02 SAO PAULO   BR', amount: 64.5 }),
        row({ description: 'AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR', amount: 64.29 }),
        row({ description: 'SEPHORA STORE PARC 03/03 SAO PAULO   BR', amount: 25.48 }),
        row({ description: 'CACAU SHOW             CUIABA        BR', amount: 26.49 }),
    ]
    const december = [row({ description: 'RenatoApareci PARC 01/03 VARZEA GRANDBR', amount: 463.94, invoiceMonth: 12 })]
    const open = { year: 2026, month: 12 }

    it('a fatura aberta de dezembro recebe as parcelas seguintes das compras de novembro (o que o BB ainda não mandou)', () => {
        const projected = projectInstallments([...november, ...december], { year: 2026, month: 12 }, open)
        expect(projected.map((p) => [p.description, p.amount])).toEqual([
            ['AMAZONMKTPLC* PARC 07/09 SANTO ANDRE BR', 64.29],
            ['GOL LINHAS A* PARC 02/03 SAO PAULO   BR', 160.97],
            ['SEPHORA IBIRA PARC 02/02 SAO PAULO   BR', 64.5],
        ])
        expect(projected.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(289.76, 2)
    })

    it('compra que terminou (03/03) e compra à vista não geram previsão', () => {
        const projected = projectInstallments(november, { year: 2026, month: 12 }, open)
        expect(projected.some((p) => p.description.startsWith('SEPHORA STORE') || p.description.startsWith('CACAU'))).toBe(false)
    })

    it('janeiro: 03/03 da GOL, 08/09 da Amazon e 02/03 da compra de dezembro', () => {
        const projected = projectInstallments([...november, ...december], { year: 2027, month: 1 }, open)
        expect(projected.map((p) => `${p.currentInstallment}/${p.installments} ${p.amount}`).sort()).toEqual(['2/3 463.94', '3/3 160.97', '8/9 64.29'])
    })

    it('quando a parcela de verdade chega, a prevista some — mesmo com 1 centavo de diferença (BB: 160,97 → 160,96)', () => {
        const arrived = row({ description: 'GOL LINHAS A* PARC 02/03 SAO PAULO   BR', amount: 160.96, invoiceMonth: 12, id: 'gol-2' })
        const projected = projectInstallments([...november, arrived], { year: 2026, month: 12 }, open)
        expect(projected.some((p) => p.description.startsWith('GOL'))).toBe(false)
        // E a 03/03 de janeiro sai da que chegou.
        const january = projectInstallments([...november, arrived], { year: 2027, month: 1 }, open)
        expect(january.find((p) => p.description.startsWith('GOL'))).toMatchObject({ currentInstallment: 3, amount: 160.96 })
    })

    it('duas passagens na mesma loja com valores diferentes são previstas separadas', () => {
        const rows = [
            row({ id: 'a', description: 'GOL LINHAS A* PARC 01/02 SAO PAULO   BR', amount: 122.37 }),
            row({ id: 'b', description: 'GOL LINHAS A* PARC 01/02 SAO PAULO   BR', amount: 115.95 }),
        ]
        expect(projectInstallments(rows, open, open).map((p) => p.amount).sort()).toEqual([115.95, 122.37])
    })

    it('fatura já fechada não recebe previsão', () => {
        expect(projectInstallments(november, { year: 2026, month: 11 }, open)).toEqual([])
    })

    it('nome dado pela pessoa é mantido', () => {
        const renamed = row({ description: 'Kit shampoo', originalDescription: 'AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR', amount: 64.29 })
        expect(projectInstallments([renamed], open, open)[0]).toMatchObject({ description: 'Kit shampoo', currentInstallment: 7, installments: 9 })
    })
})

describe('pairManualWithBank', () => {
    const OCT = 'inv-out'
    const NOV = 'inv-nov'
    const manual = (over: Partial<ManualCardRow> & Pick<ManualCardRow, 'id' | 'description' | 'amount'>): ManualCardRow => ({
        date: d('2026-09-24'),
        invoiceId: OCT,
        seriesRootId: over.id,
        dismissed: [],
        ...over,
    })
    const bank = (over: Partial<BankMatchRow> & Pick<BankMatchRow, 'id' | 'description' | 'amount'>): BankMatchRow => ({
        originalDescription: over.description,
        date: d('2026-09-18'),
        invoiceId: OCT,
        ...over,
    })

    // Fatura de outubro/2026 do BB: os três lançados à mão têm par no banco.
    const octBank = [
        bank({ id: 'amazon-5', description: 'AMAZONMKTPLC* PARC 05/09 SANTO ANDRE BR', amount: 64.29 }),
        bank({ id: 'renato-2', description: 'RenatoApareci PARC 02/02 VARZEA GRANDBR', amount: 210, date: d('2026-09-14') }),
        bank({ id: 'sephora-2', description: 'SEPHORA STORE PARC 02/03 SAO PAULO   BR', amount: 25.48, date: d('2026-09-10') }),
        bank({ id: 'cacau', description: 'CACAU SHOW             CUIABA        BR', amount: 24.99 }),
    ]

    it('casa kitshampoo (64,33) com a parcela da Amazon (64,29), troca de óleo com a parcela de 210 e sephora pelo nome', () => {
        const manuals = [
            manual({ id: 'kit-1', description: 'kitshampoo', amount: 64.33, seriesRootId: 'kit-1' }),
            manual({ id: 'oleo', description: 'troca de óleo', amount: 210 }),
            manual({ id: 'seph-1', description: 'sephora', amount: 25.48 }),
        ]
        const pairs = pairManualWithBank(manuals, octBank)
        expect(pairs).toEqual(expect.arrayContaining([
            { manualId: 'kit-1', bankId: 'amazon-5' },
            { manualId: 'oleo', bankId: 'renato-2' },
            { manualId: 'seph-1', bankId: 'sephora-2' },
        ]))
        expect(pairs).toHaveLength(3)
    })

    it('fatura diferente não casa, valor longe sem nome não casa', () => {
        expect(pairManualWithBank([manual({ id: 'x', description: 'kitshampoo', amount: 64.29, invoiceId: NOV })], octBank)).toEqual([])
        expect(pairManualWithBank([manual({ id: 'x', description: 'mercado', amount: 70 })], octBank)).toEqual([])
    })

    it('série lançada à mão vira uma sugestão só (a parcela mais antiga)', () => {
        const manuals = [
            manual({ id: 'kit-1', description: 'kitshampoo', amount: 64.33, seriesRootId: 'kit-1' }),
            manual({ id: 'kit-2', description: 'kitshampoo', amount: 64.28, seriesRootId: 'kit-1', invoiceId: NOV, date: d('2026-10-24') }),
        ]
        const banks = [...octBank, bank({ id: 'amazon-6', description: 'AMAZONMKTPLC* PARC 06/09 SANTO ANDRE BR', amount: 64.29, invoiceId: NOV, date: d('2026-10-19') })]
        expect(pairManualWithBank(manuals, banks)).toEqual([{ manualId: 'kit-1', bankId: 'amazon-5' }])
    })

    it('"Não é" vale pra série inteira do banco', () => {
        const key = bankSeriesDismissKey(octBank[0])
        expect(key.startsWith('series:')).toBe(true)
        const manuals = [manual({ id: 'kit-1', description: 'kitshampoo', amount: 64.33, dismissed: [key] })]
        expect(pairManualWithBank(manuals, octBank)).toEqual([])
    })
})
