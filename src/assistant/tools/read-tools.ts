import { z } from 'zod'
import { IStatsUseCase } from '../../types/usecases/stats.usecase'
import { ITransactionUseCase } from '../../types/usecases/transaction.usecase'
import { ICategoryUseCase } from '../../types/usecases/category.usecase'
import { ICardUseCase } from '../../types/usecases/card.usecase'
import { IPlanUseCase } from '../../types/usecases/plan.usecase'
import { IGoalUseCase } from '../../types/usecases/goal.usecase'
import { ISavingsUseCase } from '../../types/usecases/savings.usecase'
import { IInboxUseCase } from '../../types/usecases/inbox.usecase'
import { todayInSaoPaulo } from '../../utils/plan-period'
import { ReadTool } from '../types'
import {
    STATUS_LABEL,
    TYPE_LABEL,
    isFuturePeriod,
    isoDate,
    money,
    monthKey,
    monthsEndingAt,
    normalizeText,
    periodInput,
    resolvePeriod,
    typeFromLabel,
} from './format'

// Tools de leitura: só chamam os services que as telas já usam (mesmo escopo
// de conta, mesmo "mês financeiro") e devolvem um JSON enxuto, em português.
// Nenhuma muda dado.

export interface ReadToolServices {
    stats: Pick<IStatsUseCase, 'getMonthData' | 'getTotalBalance' | 'getCardInvoices' | 'getCategoryBreakdown'>
    transactions: Pick<ITransactionUseCase, 'findAll'>
    categories: Pick<ICategoryUseCase, 'findAll'>
    cards: Pick<ICardUseCase, 'findAll'>
    plans: Pick<IPlanUseCase, 'getPlan' | 'getWeek'>
    goals: Pick<IGoalUseCase, 'findAll'>
    savings: Pick<ISavingsUseCase, 'findAll'>
    inbox: Pick<IInboxUseCase, 'getInbox'>
}

const MAX_TRANSACTIONS = 200

export function buildReadTools(s: ReadToolServices): ReadTool[] {
    const resumoDoMes: ReadTool<{ ano?: number; mes?: number }> = {
        name: 'resumo_do_mes',
        label: 'Olhando o resumo do mês',
        kind: 'read',
        description:
            'Resumo de um mês financeiro: receitas e despesas pagas, saldo do mês, faturas de cartão ainda a pagar, contas pendentes sem cartão, saldo em conta e total guardado. Use primeiro para perguntas gerais ("como estou esse mês?").',
        input: z.object(periodInput),
        async run(ctx, input) {
            const { year, month } = resolvePeriod(ctx, input)
            const [data, balance] = await Promise.all([
                s.stats.getMonthData(ctx.accountId, year, month),
                s.stats.getTotalBalance(ctx.accountId, year, month),
            ])
            return {
                mes: monthKey({ year, month }),
                receitas_pagas: money(data.income),
                despesas_pagas: money(data.expense),
                saldo_do_mes: money(data.balance),
                quantidade_de_lancamentos: data.transactionCount,
                faturas_a_pagar: money(data.pendingInvoiceTotal),
                faturas_por_cartao: data.pendingInvoiceByCard.map((c) => ({ cartao: c.name, banco: c.bankName, total: money(c.total) })),
                contas_pendentes_sem_cartao: money(data.cardlessPendingTotal),
                pendencias_sem_cartao: data.cardlessPending.slice(0, 30).map((p) => ({
                    descricao: p.description,
                    valor: money(p.amount),
                    data: isoDate(p.date),
                    categoria: p.categoryName,
                    parcela: p.installments ? `${p.currentInstallment}/${p.installments}` : null,
                    recorrente: p.recurrence !== 'NONE',
                })),
                saldo_em_conta: money(balance.checkingBalance),
                saldo_total: money(balance.totalBalance),
                total_guardado: money(balance.totalSavings),
            }
        },
    }

    const gastosPorCategoria: ReadTool<{ ano?: number; mes?: number }> = {
        name: 'gastos_por_categoria',
        label: 'Somando os gastos por categoria',
        kind: 'read',
        description:
            'Total gasto e recebido por categoria num mês financeiro, do maior para o menor, com o percentual de cada categoria nas despesas. "Sem categoria" agrupa o que ainda não foi classificado.',
        input: z.object(periodInput),
        async run(ctx, input) {
            const { year, month } = resolvePeriod(ctx, input)
            const breakdown = await s.stats.getCategoryBreakdown(ctx.accountId, year, month)
            const categorias = (breakdown.categories as any[]).map((c) => ({
                categoria_id: c.categoryId ?? null,
                categoria: c.name,
                tipo: TYPE_LABEL[c.type as 'INCOME' | 'EXPENSE'] ?? c.type,
                total: money(c.total),
                lancamentos: c.count,
                percentual_das_despesas: c.percentageOfTotal != null ? Math.round(c.percentageOfTotal * 10) / 10 : undefined,
            }))
            return { mes: monthKey({ year, month }), categorias }
        },
    }

    const buscarLancamentos: ReadTool<{
        ano?: number
        mes?: number
        quantidade_de_meses?: number
        tipo?: 'receita' | 'despesa'
        status?: 'pago' | 'pendente'
        categoria_id?: string
        cartao_id?: string
        texto?: string
        limite?: number
    }> = {
        name: 'buscar_lancamentos',
        label: 'Procurando lançamentos',
        kind: 'read',
        description:
            'Lista lançamentos (receitas e despesas) com filtros. Devolve a soma e a quantidade de tudo que bateu no filtro, e os itens mais recentes até o limite. Para "quanto gastei com X", filtre por texto ou categoria e use a soma. `quantidade_de_meses` volta no tempo a partir do mês informado (ex: 3 = este mês e os 2 anteriores).',
        input: z.object({
            ...periodInput,
            quantidade_de_meses: z.number().int().min(1).max(12).optional().describe('Quantos meses olhar, terminando no mês informado. Padrão 1.'),
            tipo: z.enum(['receita', 'despesa']).optional(),
            status: z.enum(['pago', 'pendente']).optional(),
            categoria_id: z.string().optional().describe('Id da categoria (veja listar_categorias).'),
            cartao_id: z.string().optional().describe('Id do cartão ou conta (veja listar_cartoes).'),
            texto: z.string().min(2).max(80).optional().describe('Trecho da descrição, sem diferenciar acento ou maiúscula.'),
            limite: z.number().int().min(1).max(MAX_TRANSACTIONS).optional().describe('Quantos itens listar (padrão 30). A soma sempre considera todos.'),
        }),
        async run(ctx, input) {
            const end = resolvePeriod(ctx, input)
            const months = monthsEndingAt(end.year, end.month, input.quantidade_de_meses ?? 1)
            const [categories, cards] = await Promise.all([s.categories.findAll(ctx.accountId), s.cards.findAll(ctx.accountId)])
            const categoryName = new Map(categories.map((c) => [c.id, c.name]))
            const cardName = new Map(cards.map((c) => [c.id, c.name]))

            const lists = await Promise.all(
                months.map((m) =>
                    s.transactions.findAll(ctx.accountId, {
                        month: monthKey(m),
                        type: input.tipo ? typeFromLabel(input.tipo) : undefined,
                        status: input.status === 'pago' ? 'PAID' : input.status === 'pendente' ? 'PENDING' : undefined,
                        categoryId: input.categoria_id,
                        cardId: input.cartao_id,
                        compact: true,
                    }),
                ),
            )

            const needle = input.texto ? normalizeText(input.texto) : null
            const all = lists
                .flat()
                .filter((t: any) => t.status !== 'CANCELLED')
                .filter((t: any) => !needle || normalizeText(`${t.description} ${t.originalDescription ?? ''}`).includes(needle))
                .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())

            const sum = (type: 'INCOME' | 'EXPENSE') => money(all.filter((t: any) => t.type === type).reduce((acc: number, t: any) => acc + Number(t.amount), 0))
            const limit = input.limite ?? 30

            return {
                periodo: months.length === 1 ? monthKey(months[0]) : `${monthKey(months[0])} a ${monthKey(months[months.length - 1])}`,
                encontrados: all.length,
                soma_despesas: sum('EXPENSE'),
                soma_receitas: sum('INCOME'),
                mostrando: Math.min(limit, all.length),
                lancamentos: all.slice(0, limit).map((t: any) => ({
                    id: t.id,
                    data: isoDate(t.date),
                    descricao: t.description,
                    valor: money(t.amount),
                    tipo: TYPE_LABEL[t.type as 'INCOME' | 'EXPENSE'],
                    status: STATUS_LABEL[t.status as 'PAID' | 'PENDING' | 'CANCELLED'],
                    categoria: t.categoryId ? (categoryName.get(t.categoryId) ?? null) : 'Sem categoria',
                    cartao: t.cardId ? (cardName.get(t.cardId) ?? null) : null,
                    parcela: t.installments ? `${t.currentInstallment}/${t.installments}` : null,
                })),
            }
        },
    }

    const planoDoMes: ReadTool<{ ano?: number; mes?: number }> = {
        name: 'plano_do_mes',
        label: 'Abrindo o plano do mês',
        kind: 'read',
        description:
            'O planejamento do mês: orçamento, renda recebida e a receber, quanto foi planejado e gasto por grupo e por categoria (com a média dos últimos 3 meses), margem livre, desejos do mês e o que sobra. Use para "estou dentro do plano?" e "onde estou estourando?".',
        input: z.object(periodInput),
        async run(ctx, input) {
            const { year, month } = resolvePeriod(ctx, input)
            if (isFuturePeriod(ctx, { year, month })) return { erro: 'Ainda não há plano para esse mês.' }
            const plan = await s.plans.getPlan(ctx.accountId, year, month, ctx.now)
            return {
                mes: monthKey({ year, month }),
                periodo: `${plan.periodStart} a ${plan.periodEnd}`,
                status: plan.status,
                orcamento: plan.budgetAmount != null ? money(plan.budgetAmount) : null,
                orcamento_sugerido: money(plan.suggestedBudget),
                renda: {
                    recebida: money(plan.income.received),
                    a_receber: money(plan.income.pendingAhead),
                    atrasada: money(plan.income.pendingLate),
                },
                grupos: plan.groups.map((g) => ({
                    grupo: g.name,
                    planejado: money(g.planned),
                    gasto: money(g.spent),
                    categorias: g.categories.map((c) => ({
                        categoria_id: c.categoryId,
                        categoria: c.name,
                        compromissos_fixos: money(c.committed),
                        planejado_variavel: money(c.plannedVariable),
                        gasto: money(c.spent),
                        media_3_meses: money(c.average3m),
                    })),
                })),
                sem_categoria_gasto: money(plan.uncategorized.spent),
                margem_livre: money(plan.freeMargin),
                desejos: plan.wishes.map((w) => ({ nome: w.name, valor_estimado: money(w.estimatedAmount), status: w.status, cabe: w.fits })),
                sobra_prevista: money(plan.leftover),
            }
        },
    }

    const semanaAtual: ReadTool<Record<string, never>> = {
        name: 'semana_atual',
        label: 'Vendo a sua semana',
        kind: 'read',
        description:
            'O limite da semana atual: quanto pode gastar, quanto já gastou, quanto sobra por dia e se o ritmo do mês está acima ou abaixo do planejado.',
        input: z.object({}),
        async run(ctx) {
            const { year, month } = ctx.currentPeriod
            const week = await s.plans.getWeek(ctx.accountId, year, month, isoDate(todayInSaoPaulo(ctx.now)) ?? undefined, ctx.now)
            if (!week.enabled) return { limite_semanal: 'desligado', semana: `${week.weekStart} a ${week.weekEnd}` }
            return {
                limite_da_semana: money(week.limit),
                gasto_na_semana: money(week.spentThisWeek),
                disponivel: money(week.available),
                por_dia_restante: money(week.perDayRemaining),
                dias_restantes: week.daysLeftInWeek,
                ritmo: { UNDER: 'abaixo do previsto', ON_TRACK: 'dentro do previsto', OVER: 'acima do previsto' }[week.paceStatus],
                projecao_do_mes: {
                    gasto_variavel_projetado: money(week.monthPace.projectedVariableSpend),
                    diferenca_para_o_plano: money(week.monthPace.projectedDiff),
                },
                tem_plano: week.hasPlan,
            }
        },
    }

    const faturasDosCartoes: ReadTool<{ ano?: number; mes?: number }> = {
        name: 'faturas_dos_cartoes',
        label: 'Conferindo as faturas',
        kind: 'read',
        description: 'Faturas dos cartões de crédito num mês: total, quanto ainda está pendente e quantos lançamentos pendentes, por cartão.',
        input: z.object(periodInput),
        async run(ctx, input) {
            const { year, month } = resolvePeriod(ctx, input)
            const invoices = await s.stats.getCardInvoices(ctx.accountId, year, month)
            return {
                mes: monthKey({ year, month }),
                faturas: invoices.map((i) => ({
                    cartao_id: i.card.id,
                    cartao: i.card.name,
                    banco: i.card.bankName,
                    vencimento_dia: i.card.dueDate,
                    limite: i.card.limit != null ? money(i.card.limit) : null,
                    total: money(i.total),
                    pendente: money(i.totalPending),
                    lancamentos_pendentes: i.pendingCount,
                })),
            }
        },
    }

    const listarCategorias: ReadTool<Record<string, never>> = {
        name: 'listar_categorias',
        label: 'Lendo suas categorias',
        kind: 'read',
        description: 'Categorias da conta com id, nome e tipo (receita ou despesa). Use para achar o id antes de filtrar ou classificar.',
        input: z.object({}),
        async run(ctx) {
            const categories = await s.categories.findAll(ctx.accountId)
            return categories.map((c) => ({ id: c.id, nome: c.name, tipo: TYPE_LABEL[c.type] }))
        },
    }

    const listarCartoes: ReadTool<Record<string, never>> = {
        name: 'listar_cartoes',
        label: 'Lendo seus cartões e contas',
        kind: 'read',
        description: 'Cartões e contas com id, tipo, saldo calculado, limite e a fatura aberta (cartão de crédito).',
        input: z.object({}),
        async run(ctx) {
            const cards = await s.cards.findAll(ctx.accountId)
            return cards.map((c) => ({
                id: c.id,
                nome: c.name,
                banco: c.bankName,
                tipo: { CARD: 'cartão', CHECKING: 'conta corrente', SAVINGS: 'poupança' }[c.kind] ?? c.kind,
                credito: c.hasCredit,
                debito: c.hasDebit,
                saldo_calculado: money(c.calculatedBalance),
                limite: c.limit != null ? money(c.limit) : null,
                fatura_aberta: c.openInvoice
                    ? { mes: `${c.openInvoice.year}-${String(c.openInvoice.month).padStart(2, '0')}`, total: money(c.openInvoice.total), vencimento: c.openInvoice.dueDate }
                    : null,
            }))
        },
    }

    const objetivosEReservas: ReadTool<Record<string, never>> = {
        name: 'objetivos_e_reservas',
        label: 'Olhando objetivos e reservas',
        kind: 'read',
        description: 'Objetivos (meta, quanto já está separado, prazo) e reservas (quanto tem guardado em cada uma).',
        input: z.object({}),
        async run(ctx) {
            const [goals, savings] = await Promise.all([s.goals.findAll(ctx.accountId), s.savings.findAll(ctx.accountId)])
            return {
                objetivos: goals.map((g) => ({
                    id: g.id,
                    nome: g.name,
                    meta: money(g.targetAmount),
                    separado: money(g.currentAmount),
                    falta: money(Math.max(0, g.targetAmount - g.currentAmount)),
                    prazo: isoDate(g.deadline),
                })),
                reservas: savings.map((r) => ({
                    id: r.id,
                    nome: r.name,
                    guardado: money(r.currentAmount),
                    meta: Number(r.targetAmount) > 0 ? money(r.targetAmount) : null,
                    do_casal: r.isCasal,
                })),
            }
        },
    }

    const aClassificar: ReadTool<Record<string, never>> = {
        name: 'a_classificar',
        label: 'Abrindo os lançamentos sem categoria',
        kind: 'read',
        description:
            'Lançamentos que ainda não têm categoria, agrupados por estabelecimento, com a sugestão de categoria do app quando existe. Use antes de propor classificações.',
        input: z.object({}),
        async run(ctx) {
            const [inbox, categories] = await Promise.all([s.inbox.getInbox(ctx.accountId), s.categories.findAll(ctx.accountId)])
            const categoryName = new Map(categories.map((c) => [c.id, c.name]))
            return {
                total: inbox.total,
                grupos: inbox.groups.slice(0, 40).map((g) => ({
                    estabelecimento: g.label,
                    quantidade: g.count,
                    total: money(g.totalAmount),
                    sugestao: g.suggestion
                        ? { categoria_id: g.suggestion.categoryId, categoria: categoryName.get(g.suggestion.categoryId) ?? null }
                        : null,
                    lancamento_ids: g.transactions.map((t) => t.id),
                })),
            }
        },
    }

    return [
        resumoDoMes,
        gastosPorCategoria,
        buscarLancamentos,
        planoDoMes,
        semanaAtual,
        faturasDosCartoes,
        listarCategorias,
        listarCartoes,
        objetivosEReservas,
        aClassificar,
    ]
}
