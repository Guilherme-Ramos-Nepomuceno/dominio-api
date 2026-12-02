import { describe, it, expect, vi, beforeEach } from 'vitest'
import { buildReadTools, ReadToolServices } from '../tools/read-tools'
import { buildWriteTools, WriteToolServices } from '../tools/write-tools'
import { monthsEndingAt, normalizeText, resolvePeriod } from '../tools/format'
import { ReadTool, ToolContext, WriteTool } from '../types'

const ctx: ToolContext = {
    accountId: 'acc-1',
    baseUserId: 'user-1',
    now: new Date(2026, 10, 30, 10),
    monthStartDay: 1,
    currentPeriod: { year: 2026, month: 11 },
}

const categories = [
    { id: 'cat-merc', name: 'Mercado', type: 'EXPENSE' },
    { id: 'cat-sal', name: 'Salário', type: 'INCOME' },
] as any[]

const cards = [
    { id: 'card-nu', name: 'Nubank', bankName: 'nubank', kind: 'CARD', hasCredit: true, hasDebit: false, calculatedBalance: 0, limit: 5000, openInvoice: null },
    { id: 'card-cc', name: 'Conta Itaú', bankName: 'itau', kind: 'CHECKING', hasCredit: false, hasDebit: true, calculatedBalance: 1234.5, limit: null, openInvoice: null },
] as any[]

const tx = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    userId: 'acc-1',
    description: 'Compra',
    originalDescription: null,
    amount: 10,
    type: 'EXPENSE',
    status: 'PAID',
    date: new Date(2026, 10, 10, 12),
    categoryId: 'cat-merc',
    cardId: null,
    installments: null,
    currentInstallment: null,
    ...over,
})

describe('format', () => {
    it('resolve o período com padrão no mês financeiro atual', () => {
        expect(resolvePeriod(ctx, {})).toEqual({ year: 2026, month: 11 })
        expect(resolvePeriod(ctx, { mes: 3 })).toEqual({ year: 2026, month: 3 })
        expect(resolvePeriod(ctx, { ano: 2025, mes: 12 })).toEqual({ year: 2025, month: 12 })
    })

    it('volta meses atravessando o ano', () => {
        expect(monthsEndingAt(2026, 2, 3)).toEqual([
            { year: 2025, month: 12 },
            { year: 2026, month: 1 },
            { year: 2026, month: 2 },
        ])
    })

    it('normaliza texto sem acento e caixa', () => {
        expect(normalizeText('  PADARIA São João ')).toBe('padaria sao joao')
    })
})

describe('tools de leitura', () => {
    let services: ReadToolServices
    let tools: Map<string, ReadTool>

    beforeEach(() => {
        services = {
            stats: {
                getMonthData: vi.fn().mockResolvedValue({
                    month: '2026-11', income: 5000, expense: 3210.456, balance: 1789.544, transactionCount: 42,
                    pendingInvoiceTotal: 800, pendingInvoiceByCard: [{ cardId: 'card-nu', name: 'Nubank', bankName: 'nubank', total: 800 }],
                    cardlessPendingTotal: 1500,
                    cardlessPending: [{ id: 'p1', description: 'Aluguel', amount: 1500, date: '2026-11-05T12:00:00.000Z', categoryName: 'Casa', installments: null, currentInstallment: null, recurrence: 'MONTHLY' }],
                }),
                getTotalBalance: vi.fn().mockResolvedValue({ checkingBalance: 1234.5, totalBalance: 9000, totalSavings: 7765.5, income: 0, expense: 0 }),
                getCardInvoices: vi.fn(),
                getCategoryBreakdown: vi.fn().mockResolvedValue({
                    categories: [{ categoryId: 'cat-merc', name: 'Mercado', type: 'EXPENSE', total: 900, count: 9, percentageOfTotal: 28.0373 }],
                    spendingGoal: 0,
                }),
            },
            transactions: { findAll: vi.fn() },
            categories: { findAll: vi.fn().mockResolvedValue(categories) },
            cards: { findAll: vi.fn().mockResolvedValue(cards) },
            plans: { getPlan: vi.fn(), getWeek: vi.fn() },
            goals: { findAll: vi.fn().mockResolvedValue([{ id: 'g1', name: 'Viagem', targetAmount: 10000, currentAmount: 2500, deadline: new Date(2027, 5, 1) }]) },
            savings: { findAll: vi.fn().mockResolvedValue([{ id: 's1', name: 'Emergência', currentAmount: 7765.5, targetAmount: 0, isCasal: false }]) },
            inbox: { getInbox: vi.fn() },
        } as unknown as ReadToolServices
        tools = new Map(buildReadTools(services).map((t) => [t.name, t]))
    })

    it('todas as tools são de leitura e com nomes únicos', () => {
        const list = buildReadTools(services)
        expect(list.every((t) => t.kind === 'read')).toBe(true)
        expect(new Set(list.map((t) => t.name)).size).toBe(list.length)
    })

    it('resumo_do_mes usa a conta ativa e arredonda os valores', async () => {
        const result: any = await tools.get('resumo_do_mes')!.run(ctx, {})
        expect(services.stats.getMonthData).toHaveBeenCalledWith('acc-1', 2026, 11)
        expect(result.despesas_pagas).toBe(3210.46)
        expect(result.pendencias_sem_cartao[0]).toMatchObject({ descricao: 'Aluguel', recorrente: true, data: '2026-11-05' })
        expect(result.total_guardado).toBe(7765.5)
    })

    it('gastos_por_categoria traduz o tipo e arredonda o percentual', async () => {
        const result: any = await tools.get('gastos_por_categoria')!.run(ctx, { mes: 10 })
        expect(services.stats.getCategoryBreakdown).toHaveBeenCalledWith('acc-1', 2026, 10)
        expect(result.categorias[0]).toMatchObject({ categoria: 'Mercado', tipo: 'despesa', percentual_das_despesas: 28 })
    })

    it('buscar_lancamentos filtra por texto sem acento, soma tudo e limita a lista', async () => {
        ;(services.transactions.findAll as any).mockImplementation(async (_acc: string, filters: any) =>
            filters.month === '2026-11'
                ? [
                    tx('a', { description: 'PADARIA SÃO JOÃO', amount: 12.5, date: new Date(2026, 10, 3, 12) }),
                    tx('b', { description: 'Padaria Central', amount: 7.5, date: new Date(2026, 10, 20, 12), cardId: 'card-nu' }),
                    tx('c', { description: 'Mercado', amount: 300 }),
                    tx('d', { description: 'Padaria cancelada', status: 'CANCELLED', amount: 99 }),
                ]
                : [tx('e', { description: 'padaria antiga', amount: 5, date: new Date(2026, 9, 2, 12) })],
        )

        const result: any = await tools.get('buscar_lancamentos')!.run(ctx, { texto: 'padaria', quantidade_de_meses: 2, limite: 2 })

        expect(services.transactions.findAll).toHaveBeenCalledTimes(2)
        expect((services.transactions.findAll as any).mock.calls[0][1]).toMatchObject({ month: '2026-10', compact: true })
        expect(result.periodo).toBe('2026-10 a 2026-11')
        expect(result.encontrados).toBe(3)
        expect(result.soma_despesas).toBe(25)
        expect(result.mostrando).toBe(2)
        expect(result.lancamentos.map((l: any) => l.id)).toEqual(['b', 'a'])
        expect(result.lancamentos[0]).toMatchObject({ cartao: 'Nubank', categoria: 'Mercado', status: 'pago' })
    })

    it('buscar_lancamentos repassa tipo e status para o service', async () => {
        ;(services.transactions.findAll as any).mockResolvedValue([])
        await tools.get('buscar_lancamentos')!.run(ctx, { tipo: 'receita', status: 'pendente', categoria_id: 'cat-sal' })
        expect((services.transactions.findAll as any).mock.calls[0][1]).toMatchObject({ type: 'INCOME', status: 'PENDING', categoryId: 'cat-sal' })
    })

    it('plano_do_mes recusa mês além do próximo', async () => {
        const result: any = await tools.get('plano_do_mes')!.run(ctx, { ano: 2027, mes: 3 })
        expect(result.erro).toBeDefined()
        expect(services.plans.getPlan).not.toHaveBeenCalled()
    })

    it('objetivos_e_reservas calcula quanto falta', async () => {
        const result: any = await tools.get('objetivos_e_reservas')!.run(ctx, {})
        expect(result.objetivos[0]).toMatchObject({ nome: 'Viagem', falta: 7500, prazo: '2027-06-01' })
        expect(result.reservas[0]).toMatchObject({ nome: 'Emergência', meta: null })
    })

    it('a_classificar traz o nome da categoria sugerida', async () => {
        ;(services.inbox.getInbox as any).mockResolvedValue({
            total: 2,
            groups: [{ key: 'k', merchantKey: 'ifood', label: 'IFOOD', count: 2, totalAmount: 80, suggestion: { categoryId: 'cat-merc', source: 'RULE', confidence: 'HIGH' }, transactions: [{ id: 't1' }, { id: 't2' }] }],
        })
        const result: any = await tools.get('a_classificar')!.run(ctx, {})
        expect(result.grupos[0]).toMatchObject({ sugestao: { categoria_id: 'cat-merc', categoria: 'Mercado' }, lancamento_ids: ['t1', 't2'] })
    })
})

describe('tools de escrita', () => {
    let services: WriteToolServices
    let tools: Map<string, WriteTool>

    beforeEach(() => {
        services = {
            transactions: {
                create: vi.fn().mockResolvedValue({ id: 'new-tx' }),
                findById: vi.fn(async (_acc: string, id: string) => tx(id, { amount: id === 't1' ? 30 : 20 })),
            },
            categories: { findAll: vi.fn().mockResolvedValue(categories) },
            cards: { findAll: vi.fn().mockResolvedValue(cards) },
            goals: { create: vi.fn().mockResolvedValue({ id: 'goal-1' }) },
            inbox: { categorize: vi.fn().mockResolvedValue({ updated: 2, ruleSuggestion: null }) },
            rules: { create: vi.fn().mockResolvedValue({ id: 'rule-1' }) },
        } as unknown as WriteToolServices
        tools = new Map(buildWriteTools(services).map((t) => [t.name, t]))
    })

    it('criar_lancamento monta o resumo e só grava no apply', async () => {
        const tool = tools.get('criar_lancamento')!
        const { summary, payload } = await tool.prepare(ctx, { descricao: 'Feira', valor: 45, tipo: 'despesa', data: '2026-11-29', categoria_id: 'cat-merc', cartao_id: 'card-nu' })
        expect(summary).toContain('Registrar despesa de R$')
        expect(summary).toContain('"Feira" em 29/11/2026, categoria Mercado no Nubank (crédito)')
        expect(services.transactions.create).not.toHaveBeenCalled()

        await tool.apply(ctx, payload)
        const [account, dto] = (services.transactions.create as any).mock.calls[0]
        expect(account).toBe('acc-1')
        expect(dto).toMatchObject({ description: 'Feira', amount: 45, type: 'EXPENSE', status: 'PAID', categoryId: 'cat-merc', cardId: 'card-nu', paymentMethod: 'CREDIT' })
        expect(dto.date).toEqual(new Date(2026, 10, 29, 12))
    })

    it('criar_lancamento recusa categoria do outro tipo, cartão de fora e data impossível', async () => {
        const tool = tools.get('criar_lancamento')!
        await expect(tool.prepare(ctx, { descricao: 'x', valor: 1, tipo: 'receita', data: '2026-11-01', categoria_id: 'cat-merc' })).rejects.toThrow(/Mercado é de despesa/)
        await expect(tool.prepare(ctx, { descricao: 'x', valor: 1, tipo: 'despesa', data: '2026-11-01', cartao_id: 'outro' })).rejects.toThrow(/não encontrado/)
        await expect(tool.prepare(ctx, { descricao: 'x', valor: 1, tipo: 'despesa', data: '2026-02-31' })).rejects.toThrow(/Data inválida/)
        await expect(tool.prepare(ctx, { descricao: 'x', valor: 1, tipo: 'despesa', data: '2026-11-01', cartao_id: 'card-cc', forma_pagamento: 'credito' })).rejects.toThrow(/não tem função crédito/)
    })

    it('criar_lancamento em conta corrente vira débito', async () => {
        const { payload } = await tools.get('criar_lancamento')!.prepare(ctx, { descricao: 'Pix', valor: 10, tipo: 'despesa', data: '2026-11-01', cartao_id: 'card-cc' })
        expect(payload.paymentMethod).toBe('DEBIT')
    })

    it('classificar_lancamentos soma, tira repetidos e aplica pela caixa de entrada', async () => {
        const tool = tools.get('classificar_lancamentos')!
        const { summary, payload } = await tool.prepare(ctx, { lancamento_ids: ['t1', 't2', 't1'], categoria_id: 'cat-merc' })
        expect(summary).toMatch(/Classificar 2 lançamentos \(R\$\s50,00\) como Mercado/)
        await tool.apply(ctx, payload)
        expect(services.inbox.categorize).toHaveBeenCalledWith('acc-1', ['t1', 't2'], 'cat-merc')
    })

    it('classificar_lancamentos recusa lançamento do casal que não é da conta', async () => {
        ;(services.transactions.findById as any).mockResolvedValueOnce(tx('t1', { userId: 'parceiro' }))
        await expect(tools.get('classificar_lancamentos')!.prepare(ctx, { lancamento_ids: ['t1'], categoria_id: 'cat-merc' })).rejects.toThrow(/desta conta/)
    })

    it('criar_regra_de_categoria cria regra manual', async () => {
        const tool = tools.get('criar_regra_de_categoria')!
        const { summary, payload } = await tool.prepare(ctx, { texto: 'IFOOD', categoria_id: 'cat-merc' })
        expect(summary).toBe('Criar a regra: sempre colocar "IFOOD" em Mercado')
        await tool.apply(ctx, payload)
        expect(services.rules.create).toHaveBeenCalledWith('acc-1', { description: 'IFOOD', categoryId: 'cat-merc', source: 'MANUAL' })
    })

    it('criar_objetivo exige prazo no futuro', async () => {
        const tool = tools.get('criar_objetivo')!
        await expect(tool.prepare(ctx, { nome: 'Carro', valor_meta: 1000, prazo: '2020-01-01' })).rejects.toThrow(/futuro/)
        const { payload } = await tool.prepare(ctx, { nome: 'Carro', valor_meta: 50000, prazo: '2028-01-01' })
        await tool.apply(ctx, payload)
        expect(services.goals.create).toHaveBeenCalledWith('acc-1', { name: 'Carro', targetAmount: 50000, deadline: new Date(2028, 0, 1, 12) })
    })
})
