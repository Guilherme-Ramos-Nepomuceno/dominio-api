import 'reflect-metadata'
import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../config/prisma'
import { container } from '../../containers'
import { TOKENS } from '../../containers/constants'
import { AssistantRepository } from '../../repositories/assistant.repository'
import { UserRepository } from '../../repositories/user.repository'
import { AssistantService } from '../../services/assistant.service'
import { AssistantToolbox } from '../../assistant/toolbox'
import { AssistantStreamEvent, RunTurnArgs, TurnRunner } from '../../assistant/types'
import { createUser, seedFullAccount } from './account-fixture'

afterAll(async () => {
    await prisma.$disconnect()
})

const repository = new AssistantRepository()
const users = new UserRepository()
const toolbox = container.resolve<AssistantToolbox>(TOKENS.AssistantToolbox)

// Loop falso: em vez de um modelo, um roteiro que chama as tools de verdade
// (services e banco reais). Guarda o que recebeu para conferir depois.
function scriptedRunner(script: (args: RunTurnArgs) => Promise<{ text: string }>) {
    const seen: RunTurnArgs[] = []
    const runner: TurnRunner = {
        async runTurn(args) {
            seen.push(args)
            const { text } = await script(args)
            return { messages: [...args.history, { role: 'user', content: args.userText }, { role: 'assistant', content: text }], text, stop: 'end' }
        },
    }
    return { runner, seen }
}

async function setup(runner: TurnRunner) {
    const user = await createUser(prisma)
    await seedFullAccount(prisma, user.id)
    const service = new AssistantService(repository, users, toolbox, () => runner, async () => ['claude-opus-5-5'])
    await service.saveConnection(user.id, { provider: 'ANTHROPIC', model: 'claude-opus-5-5', apiKey: 'sk-ant-teste-integracao', consent: true })
    return { user, service }
}

async function send(service: AssistantService, userId: string, message: string, conversationId?: string) {
    const events: AssistantStreamEvent[] = []
    const session = await service.prepareChat(userId, userId, { message, conversationId })
    await session.run((e) => events.push(e), new AbortController().signal)
    return { events, conversationId: session.conversationId }
}

describe('assistente (banco real)', () => {
    it('consulta com tools reais, propõe, confirma e avisa o modelo no turno seguinte', async () => {
        let category = ''
        const { runner, seen } = scriptedRunner(async (args) => {
            if (args.userText.includes('registra')) {
                const proposal = JSON.parse((await args.execute('criar_lancamento', {
                    descricao: 'Feira do sábado', valor: 87.4, tipo: 'despesa', data: '2026-11-28', categoria_id: category,
                })).content)
                expect(proposal.status).toBe('aguardando_confirmacao')
                return { text: 'Confirme no botão.' }
            }
            const cats = JSON.parse((await args.execute('listar_categorias', {})).content)
            category = cats.find((c: any) => c.nome === 'Mercado').id
            const search = JSON.parse((await args.execute('buscar_lancamentos', { ano: 2026, mes: 11, texto: 'parcelada' })).content)
            return { text: `Achei ${search.encontrados}, soma ${search.soma_despesas}` }
        })
        const { user, service } = await setup(runner)

        const first = await send(service, user.id, 'quanto gastei com a compra parcelada?')
        expect(first.events.at(-1)).toEqual({ type: 'done', stop: 'end' })
        expect(first.events.find((e) => e.type === 'text')).toBeUndefined() // o roteiro não emite texto
        const conversation = await service.getConversation(user.id, user.id, first.conversationId)
        expect(conversation.title).toBe('quanto gastei com a compra parcelada?')
        expect(conversation.transcript[1].text).toBe('Achei 1, soma 300')
        expect(conversation.transcript[1].tools).toEqual(['Lendo suas categorias', 'Procurando lançamentos'])

        const second = await send(service, user.id, 'registra 87,40 da feira de sábado', first.conversationId)
        const action = second.events.find((e) => e.type === 'action') as any
        expect(action.action.status).toBe('PENDING')
        expect(await prisma.transaction.count({ where: { userId: user.id, description: 'Feira do sábado' } })).toBe(0)

        const confirmed = await service.confirmAction(user.id, user.id, action.action.id)
        expect(confirmed.status).toBe('CONFIRMED')
        const created = await prisma.transaction.findFirst({ where: { userId: user.id, description: 'Feira do sábado' } })
        expect(Number(created!.amount)).toBe(87.4)
        expect(created!.categoryId).toBe(category)

        // Clicar de novo não cria outro.
        await service.confirmAction(user.id, user.id, action.action.id)
        expect(await prisma.transaction.count({ where: { userId: user.id, description: 'Feira do sábado' } })).toBe(1)

        await send(service, user.id, 'pronto?', first.conversationId)
        expect(seen.at(-1)!.userText).toContain('"Registrar despesa de R$')
        expect(seen.at(-1)!.userText).toContain('(confirmada)')
        // O histórico de cada turno começa com o anterior (só cresce).
        expect((seen.at(-1)!.history as unknown[]).length).toBe(4)

        await users.deleteAccount(user.id)
        expect(await prisma.assistantConversation.count({ where: { ownerId: user.id } })).toBe(0)
        expect(await prisma.aiConnection.count({ where: { userId: user.id } })).toBe(0)
    })

    it('dois "Confirmar" ao mesmo tempo aplicam uma vez só', async () => {
        const { runner } = scriptedRunner(async (args) => {
            await args.execute('criar_objetivo', { nome: 'Carro novo', valor_meta: 40000 })
            return { text: 'ok' }
        })
        const { user, service } = await setup(runner)
        const { events } = await send(service, user.id, 'cria um objetivo de carro')
        const actionId = (events.find((e) => e.type === 'action') as any).action.id

        await Promise.all([
            service.confirmAction(user.id, user.id, actionId),
            service.confirmAction(user.id, user.id, actionId),
            service.confirmAction(user.id, user.id, actionId),
        ])
        expect(await prisma.goal.count({ where: { userId: user.id, name: 'Carro novo' } })).toBe(1)

        await users.deleteAccount(user.id)
    })

    it('gravação com versão velha não sobrescreve outra resposta', async () => {
        const { runner } = scriptedRunner(async () => ({ text: 'ok' }))
        const { user, service } = await setup(runner)
        const { conversationId } = await send(service, user.id, 'oi')

        const row = await repository.findConversation(conversationId)
        expect(row!.version).toBe(1)
        expect(await repository.saveConversationTurn(conversationId, 0, { messages: [], transcript: [] })).toBe(false)
        expect(await repository.saveConversationTurn(conversationId, 1, { messages: [], transcript: [] })).toBe(true)

        await users.deleteAccount(user.id)
    })

    it('a chave fica criptografada no banco', async () => {
        const { runner } = scriptedRunner(async () => ({ text: 'ok' }))
        const { user } = await setup(runner)
        const row = await prisma.aiConnection.findUnique({ where: { userId: user.id } })
        expect(row!.apiKeyCiphertext).not.toContain('sk-ant')
        expect(row!.keyHint).toBe('acao')
        await users.deleteAccount(user.id)
    })
})
