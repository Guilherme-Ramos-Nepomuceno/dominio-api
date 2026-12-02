import { z } from 'zod'
import { AppError } from '../../errors/AppError'
import { ITransactionUseCase } from '../../types/usecases/transaction.usecase'
import { ICategoryUseCase } from '../../types/usecases/category.usecase'
import { ICardUseCase } from '../../types/usecases/card.usecase'
import { IGoalUseCase } from '../../types/usecases/goal.usecase'
import { IInboxUseCase } from '../../types/usecases/inbox.usecase'
import { ICategoryRuleUseCase } from '../../types/usecases/category-rule.usecase'
import { WriteTool } from '../types'
import { TYPE_LABEL, money, typeFromLabel } from './format'

// Tools que mudam dados. `prepare` confere na conta ativa (categoria, cartão e
// lançamentos precisam ser dela) e escreve o resumo; `apply` chama o mesmo
// service da tela, com o payload já conferido.

export interface WriteToolServices {
    transactions: Pick<ITransactionUseCase, 'create' | 'findById'>
    categories: Pick<ICategoryUseCase, 'findAll'>
    cards: Pick<ICardUseCase, 'findAll'>
    goals: Pick<IGoalUseCase, 'create'>
    inbox: Pick<IInboxUseCase, 'categorize'>
    rules: Pick<ICategoryRuleUseCase, 'create'>
}

const MAX_BATCH = 100

function brl(value: number): string {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function brDate(iso: string): string {
    const [y, m, d] = iso.split('-')
    return `${d}/${m}/${y}`
}

const isoDateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD')

function parseIsoDate(iso: string): Date {
    const [y, m, d] = iso.split('-').map(Number)
    const date = new Date(y, m - 1, d, 12) // lançamentos ficam ao meio-dia (ver plan-period)
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) throw new AppError('Data inválida', 400)
    return date
}

export function buildWriteTools(s: WriteToolServices): WriteTool[] {
    type CreateInput = {
        descricao: string
        valor: number
        tipo: 'receita' | 'despesa'
        data: string
        categoria_id?: string
        cartao_id?: string
        forma_pagamento?: 'credito' | 'debito'
        status?: 'pago' | 'pendente'
    }
    type CreatePayload = {
        description: string
        amount: number
        type: 'INCOME' | 'EXPENSE'
        date: string
        categoryId: string | null
        cardId: string | null
        paymentMethod: 'CREDIT' | 'DEBIT' | null
        status: 'PAID' | 'PENDING'
    }

    const criarLancamento: WriteTool<CreateInput, CreatePayload> = {
        name: 'criar_lancamento',
        label: 'Preparando um lançamento',
        kind: 'write',
        description:
            'Propõe registrar uma receita ou despesa. Não grava na hora: a pessoa confirma no app. Use só quando ela pedir para registrar algo.',
        input: z.object({
            descricao: z.string().trim().min(1).max(120),
            valor: z.number().positive().max(10_000_000).describe('Valor positivo em reais.'),
            tipo: z.enum(['receita', 'despesa']),
            data: isoDateInput.describe('Data do lançamento, AAAA-MM-DD.'),
            categoria_id: z.string().optional().describe('Id de listar_categorias, do mesmo tipo. Sem ela, vai para "A classificar".'),
            cartao_id: z.string().optional().describe('Id de listar_cartoes.'),
            forma_pagamento: z.enum(['credito', 'debito']).optional().describe('Só com cartão que tem crédito e débito.'),
            status: z.enum(['pago', 'pendente']).optional().describe('Padrão: pago.'),
        }),
        async prepare(ctx, input) {
            parseIsoDate(input.data)
            const type = typeFromLabel(input.tipo)
            const [categories, cards] = await Promise.all([s.categories.findAll(ctx.accountId), s.cards.findAll(ctx.accountId)])

            const category = input.categoria_id ? categories.find((c) => c.id === input.categoria_id) : null
            if (input.categoria_id && !category) throw new AppError('Categoria não encontrada nesta conta', 404)
            if (category && category.type !== type) throw new AppError(`A categoria ${category.name} é de ${TYPE_LABEL[category.type]}, não de ${input.tipo}`, 400)

            const card = input.cartao_id ? cards.find((c) => c.id === input.cartao_id) : null
            if (input.cartao_id && !card) throw new AppError('Cartão ou conta não encontrado nesta conta', 404)

            let paymentMethod: 'CREDIT' | 'DEBIT' | null = null
            if (card) {
                if (input.forma_pagamento === 'credito') paymentMethod = 'CREDIT'
                else if (input.forma_pagamento === 'debito') paymentMethod = 'DEBIT'
                else if (card.hasCredit && !card.hasDebit) paymentMethod = 'CREDIT'
                else paymentMethod = 'DEBIT'
                if (paymentMethod === 'CREDIT' && !card.hasCredit) throw new AppError(`${card.name} não tem função crédito`, 400)
            }

            const status = input.status === 'pendente' ? 'PENDING' : 'PAID'
            const payload: CreatePayload = {
                description: input.descricao,
                amount: money(input.valor),
                type,
                date: input.data,
                categoryId: category?.id ?? null,
                cardId: card?.id ?? null,
                paymentMethod,
                status,
            }
            const where = card ? ` no ${card.name}${paymentMethod === 'CREDIT' ? ' (crédito)' : ''}` : ''
            const summary =
                `Registrar ${input.tipo} de ${brl(payload.amount)} "${payload.description}" em ${brDate(input.data)}` +
                `${category ? `, categoria ${category.name}` : ', sem categoria'}${where}${status === 'PENDING' ? ', pendente' : ''}`
            return { summary, payload }
        },
        async apply(ctx, payload) {
            const created = await s.transactions.create(ctx.accountId, {
                description: payload.description,
                amount: payload.amount,
                type: payload.type,
                date: parseIsoDate(payload.date),
                status: payload.status,
                categoryId: payload.categoryId,
                ...(payload.cardId ? { cardId: payload.cardId } : {}),
                ...(payload.paymentMethod ? { paymentMethod: payload.paymentMethod } : {}),
            })
            return { lancamento_id: created.id }
        },
    }

    const classificarLancamentos: WriteTool<
        { lancamento_ids: string[]; categoria_id: string },
        { transactionIds: string[]; categoryId: string }
    > = {
        name: 'classificar_lancamentos',
        label: 'Preparando a classificação',
        kind: 'write',
        description:
            'Propõe colocar uma categoria em um ou mais lançamentos (ids de a_classificar ou buscar_lancamentos). A pessoa confirma no app.',
        input: z.object({
            lancamento_ids: z.array(z.string()).min(1).max(MAX_BATCH),
            categoria_id: z.string().describe('Id de listar_categorias, do mesmo tipo dos lançamentos.'),
        }),
        async prepare(ctx, input) {
            const ids = Array.from(new Set(input.lancamento_ids))
            const categories = await s.categories.findAll(ctx.accountId)
            const category = categories.find((c) => c.id === input.categoria_id)
            if (!category) throw new AppError('Categoria não encontrada nesta conta', 404)

            const transactions = await Promise.all(ids.map((id) => s.transactions.findById(ctx.accountId, id)))
            if (transactions.some((t) => t.userId !== ctx.accountId)) throw new AppError('Só dá para classificar lançamentos desta conta', 400)
            if (transactions.some((t) => t.type !== category.type)) {
                throw new AppError(`A categoria ${category.name} é de ${TYPE_LABEL[category.type]}; algum lançamento é do outro tipo`, 400)
            }

            const total = transactions.reduce((sum, t) => sum + Number(t.amount), 0)
            const first = transactions[0]
            const summary =
                transactions.length === 1
                    ? `Classificar "${first.description}" (${brl(money(total))}) como ${category.name}`
                    : `Classificar ${transactions.length} lançamentos (${brl(money(total))}) como ${category.name}`
            return { summary, payload: { transactionIds: ids, categoryId: category.id } }
        },
        async apply(ctx, payload) {
            const result = await s.inbox.categorize(ctx.accountId, payload.transactionIds, payload.categoryId)
            return { classificados: result.updated }
        },
    }

    const criarRegra: WriteTool<{ texto: string; categoria_id: string }, { description: string; categoryId: string }> = {
        name: 'criar_regra_de_categoria',
        label: 'Preparando uma regra',
        kind: 'write',
        description:
            'Propõe uma regra "sempre colocar lançamentos deste estabelecimento nesta categoria". `texto` é a descrição do estabelecimento como aparece nos lançamentos. A pessoa confirma no app.',
        input: z.object({
            texto: z.string().trim().min(3).max(80),
            categoria_id: z.string(),
        }),
        async prepare(ctx, input) {
            const categories = await s.categories.findAll(ctx.accountId)
            const category = categories.find((c) => c.id === input.categoria_id)
            if (!category) throw new AppError('Categoria não encontrada nesta conta', 404)
            return {
                summary: `Criar a regra: sempre colocar "${input.texto}" em ${category.name}`,
                payload: { description: input.texto, categoryId: category.id },
            }
        },
        async apply(ctx, payload) {
            const rule = await s.rules.create(ctx.accountId, { description: payload.description, categoryId: payload.categoryId, source: 'MANUAL' })
            return { regra_id: rule.id }
        },
    }

    const criarObjetivo: WriteTool<
        { nome: string; valor_meta: number; prazo?: string },
        { name: string; targetAmount: number; deadline: string | null }
    > = {
        name: 'criar_objetivo',
        label: 'Preparando um objetivo',
        kind: 'write',
        description: 'Propõe criar um objetivo (ex: viagem, troca de carro) com valor e prazo opcional. A pessoa confirma no app.',
        input: z.object({
            nome: z.string().trim().min(1).max(60),
            valor_meta: z.number().positive().max(100_000_000),
            prazo: isoDateInput.optional().describe('Data alvo, AAAA-MM-DD.'),
        }),
        async prepare(ctx, input) {
            if (input.prazo) {
                const deadline = parseIsoDate(input.prazo)
                if (deadline.getTime() < ctx.now.getTime()) throw new AppError('O prazo precisa ser no futuro', 400)
            }
            const payload = { name: input.nome, targetAmount: money(input.valor_meta), deadline: input.prazo ?? null }
            const summary = `Criar o objetivo "${payload.name}" de ${brl(payload.targetAmount)}${payload.deadline ? ` até ${brDate(payload.deadline)}` : ''}`
            return { summary, payload }
        },
        async apply(ctx, payload) {
            const goal = await s.goals.create(ctx.accountId, {
                name: payload.name,
                targetAmount: payload.targetAmount,
                ...(payload.deadline ? { deadline: parseIsoDate(payload.deadline) } : {}),
            })
            return { objetivo_id: goal.id }
        },
    }

    return [criarLancamento, classificarLancamentos, criarRegra, criarObjetivo]
}
