import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { z } from 'zod'
import { AssistantService, ACTION_TTL_MS, MAX_HISTORY_CHARS } from '../assistant.service'
import { IAssistantRepository } from '../../types/protocols/assistant-repository.protocol'
import { AssistantToolbox } from '../../assistant/toolbox'
import { AssistantProviderError, AssistantStreamEvent, RunTurnArgs, ToolContext, TurnRunner, WriteTool } from '../../assistant/types'
import { decryptWithKey, encryptWithKey, getAiKeysEncryptionKey } from '../../config/crypto'

const ctx: ToolContext = {
    accountId: 'acc-1',
    baseUserId: 'user-1',
    now: new Date(2026, 10, 30, 10),
    monthStartDay: 1,
    currentPeriod: { year: 2026, month: 11 },
}

function connectionRow(over: Record<string, unknown> = {}) {
    const key = getAiKeysEncryptionKey()!
    return {
        id: 'conn-1',
        userId: 'user-1',
        provider: 'ANTHROPIC',
        model: 'claude-opus-5-5',
        apiKeyCiphertext: encryptWithKey(key, 'sk-ant-chave-real'),
        keyHint: 'real',
        dataConsentAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...over,
    } as any
}

function conversationRow(over: Record<string, unknown> = {}) {
    return {
        id: 'conv-1',
        ownerId: 'user-1',
        accountId: 'acc-1',
        provider: 'ANTHROPIC',
        model: 'claude-opus-5-5',
        systemPrompt: 'sistema',
        messages: [],
        transcript: [],
        title: null,
        version: 0,
        createdAt: new Date(2026, 10, 30, 9),
        updatedAt: new Date(2026, 10, 30, 9),
        ...over,
    } as any
}

const writeTool: WriteTool = {
    name: 'criar_lancamento',
    label: 'Preparando um lançamento',
    kind: 'write',
    description: 'd',
    input: z.object({ valor: z.number() }),
    prepare: vi.fn(async (_c, input: any) => ({ summary: `Registrar ${input.valor}`, payload: { amount: input.valor } })),
    apply: vi.fn(async () => ({ lancamento_id: 'tx-1' })),
}

describe('AssistantService', () => {
    let repo: Mocked<IAssistantRepository>
    let toolbox: Mocked<Pick<AssistantToolbox, 'all' | 'find' | 'context'>>
    let runner: Mocked<TurnRunner>
    let listModels: ReturnType<typeof vi.fn>
    let users: { findById: ReturnType<typeof vi.fn> }
    let sut: AssistantService

    beforeEach(() => {
        repo = {
            findConnection: vi.fn(),
            upsertConnection: vi.fn(),
            updateConnectionModel: vi.fn(),
            deleteConnection: vi.fn(),
            createConversation: vi.fn(),
            findConversation: vi.fn(),
            listConversations: vi.fn(),
            saveConversationTurn: vi.fn().mockResolvedValue(true),
            updateConversationTitle: vi.fn(),
            deleteConversation: vi.fn(),
            createAction: vi.fn(),
            findAction: vi.fn(),
            claimAction: vi.fn().mockResolvedValue(true),
            finishAction: vi.fn(),
            listActions: vi.fn().mockResolvedValue([]),
            listResolvedSince: vi.fn().mockResolvedValue([]),
        }
        toolbox = {
            all: vi.fn(() => [writeTool]),
            find: vi.fn((name: string) => (name === writeTool.name ? writeTool : undefined)),
            context: vi.fn(async () => ctx),
        } as any
        runner = { runTurn: vi.fn() }
        listModels = vi.fn().mockResolvedValue(['claude-opus-5-5', 'claude-sonnet-5-5'])
        users = { findById: vi.fn().mockResolvedValue({ id: 'user-1', name: 'Ana Souza', accountType: 'PERSONAL' }) }
        sut = new AssistantService(repo, users as any, toolbox as any, () => runner, listModels as any)
        vi.mocked(writeTool.apply).mockClear()
    })

    describe('conexão', () => {
        it('getStatus nunca devolve a chave, só os 4 últimos caracteres', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            const status = await sut.getStatus('user-1')
            expect(status.enabled).toBe(true)
            expect(status.connection).toMatchObject({ provider: 'ANTHROPIC', keyHint: 'real' })
            expect(JSON.stringify(status)).not.toContain('sk-ant')
            expect(JSON.stringify(status)).not.toContain('Ciphertext')
        })

        it('saveConnection confere a chave no provedor e grava criptografada', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            await sut.saveConnection('user-1', { provider: 'ANTHROPIC', model: 'claude-sonnet-5-5', apiKey: ' sk-ant-nova-chave-1234 ', consent: true })

            expect(listModels).toHaveBeenCalledWith('ANTHROPIC', 'sk-ant-nova-chave-1234')
            const [userId, data] = repo.upsertConnection.mock.calls[0]
            expect(userId).toBe('user-1')
            expect(data).toMatchObject({ provider: 'ANTHROPIC', model: 'claude-sonnet-5-5', keyHint: '1234' })
            expect(data.apiKeyCiphertext).not.toContain('sk-ant')
            expect(decryptWithKey(getAiKeysEncryptionKey()!, data.apiKeyCiphertext)).toBe('sk-ant-nova-chave-1234')
        })

        it('saveConnection recusa modelo fora da lista do Claude e modelo que a chave não alcança', async () => {
            await expect(sut.saveConnection('user-1', { provider: 'ANTHROPIC', model: 'claude-3-opus', apiKey: 'sk-ant-xxxxxxxxxx', consent: true })).rejects.toMatchObject({ statusCode: 400 })
            listModels.mockResolvedValueOnce(['gpt-a'])
            await expect(sut.saveConnection('user-1', { provider: 'OPENAI', model: 'gpt-b', apiKey: 'sk-xxxxxxxxxxxx', consent: true })).rejects.toThrow(/não aparece/)
            expect(repo.upsertConnection).not.toHaveBeenCalled()
        })

        it('sem chave nova, troca só o modelo usando a chave salva', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            await sut.saveConnection('user-1', { provider: 'ANTHROPIC', model: 'claude-sonnet-5-5', consent: true })
            expect(listModels).toHaveBeenCalledWith('ANTHROPIC', 'sk-ant-chave-real')
            expect(repo.updateConnectionModel).toHaveBeenCalledWith('user-1', 'claude-sonnet-5-5')
            expect(repo.upsertConnection).not.toHaveBeenCalled()
        })

        it('trocar de provedor exige chave nova', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            await expect(sut.saveConnection('user-1', { provider: 'OPENAI', model: 'gpt-x', consent: true })).rejects.toThrow(/Cole a chave/)
        })

        it('chave recusada pelo provedor vira 400 com a mensagem traduzida', async () => {
            listModels.mockRejectedValueOnce(new AssistantProviderError('INVALID_KEY', 'A chave do Claude foi recusada.'))
            await expect(sut.listModels('user-1', 'ANTHROPIC', 'sk-ant-ruim-123456')).rejects.toMatchObject({ statusCode: 400, message: 'A chave do Claude foi recusada.' })
        })
    })

    describe('chat', () => {
        function collect() {
            const events: AssistantStreamEvent[] = []
            return { events, emit: (e: AssistantStreamEvent) => events.push(e) }
        }

        it('sem conexão, pede para configurar (409)', async () => {
            repo.findConnection.mockResolvedValue(null)
            await expect(sut.prepareChat('user-1', 'acc-1', { message: 'oi' })).rejects.toMatchObject({ statusCode: 409 })
        })

        it('conversa nova: fixa provedor, modelo e system prompt; grava histórico e transcrição', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.createConversation.mockResolvedValue(conversationRow())
            runner.runTurn.mockImplementation(async (args: RunTurnArgs) => {
                args.emit({ type: 'text', delta: 'Oi Ana' })
                return { messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'Oi Ana' }], text: 'Oi Ana', stop: 'end' }
            })

            const session = await sut.prepareChat('user-1', 'acc-1', { message: '  quanto gastei?  ' })
            const { events, emit } = collect()
            await session.run(emit, new AbortController().signal)

            const created = repo.createConversation.mock.calls[0][0]
            expect(created).toMatchObject({ ownerId: 'user-1', accountId: 'acc-1', provider: 'ANTHROPIC', model: 'claude-opus-5-5' })
            expect(created.systemPrompt).toContain('Você conversa com Ana')

            const args = runner.runTurn.mock.calls[0][0]
            expect(args.apiKey).toBe('sk-ant-chave-real')
            expect(args.userText).toMatch(/^\[Contexto: hoje é segunda-feira, 30\/11\/2026\. mês financeiro atual: 11\/2026/)
            expect(args.userText.endsWith('\n\nquanto gastei?')).toBe(true)
            expect(args.maxRounds).toBeGreaterThan(0)

            const [id, version, saved] = repo.saveConversationTurn.mock.calls[0]
            expect(id).toBe('conv-1')
            expect(version).toBe(0)
            expect(saved.title).toBe('quanto gastei?')
            const transcript = saved.transcript as any[]
            expect(transcript.map((t) => [t.role, t.text])).toEqual([
                ['user', 'quanto gastei?'],
                ['assistant', 'Oi Ana'],
            ])
            expect(events[0]).toEqual({ type: 'conversation', id: 'conv-1', title: null })
            expect(events.at(-1)).toEqual({ type: 'done', stop: 'end' })
        })

        it('proposta de escrita vira ação PENDING, evento e id na transcrição', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(conversationRow())
            repo.createAction.mockResolvedValue({ id: 'act-1', toolName: 'criar_lancamento', summary: 'Registrar 45', status: 'PENDING', error: null } as any)
            runner.runTurn.mockImplementation(async (args: RunTurnArgs) => {
                const execution = await args.execute('criar_lancamento', { valor: 45 })
                expect(JSON.parse(execution.content).status).toBe('aguardando_confirmacao')
                return { messages: [], text: 'Confirme no botão.', stop: 'end' }
            })

            const session = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'registra 45 na feira' })
            const { events, emit } = collect()
            await session.run(emit, new AbortController().signal)

            expect(writeTool.apply).not.toHaveBeenCalled()
            expect(repo.createAction).toHaveBeenCalledWith({ conversationId: 'conv-1', toolName: 'criar_lancamento', input: { amount: 45 }, summary: 'Registrar 45' })
            expect(events.find((e) => e.type === 'action')).toMatchObject({ action: { id: 'act-1', status: 'PENDING' } })
            expect(events.filter((e) => e.type === 'tool').map((e: any) => e.status)).toEqual(['start', 'done'])
            const transcript = repo.saveConversationTurn.mock.calls[0][2].transcript as any[]
            expect(transcript[1]).toMatchObject({ actionIds: ['act-1'], tools: ['Preparando um lançamento'] })
        })

        it('avisa o modelo das ações resolvidas desde o turno anterior', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(
                conversationRow({ transcript: [{ id: 'u', role: 'user', text: 'x', at: '2026-11-30T12:00:00.000Z' }, { id: 'a', role: 'assistant', text: 'y', at: '2026-11-30T12:00:05.000Z' }] }),
            )
            repo.listResolvedSince.mockResolvedValue([{ summary: 'Registrar 45', status: 'CONFIRMED' }] as any)
            runner.runTurn.mockResolvedValue({ messages: [], text: 'ok', stop: 'end' })

            const session = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'e agora?' })
            await session.run(() => { }, new AbortController().signal)

            expect(repo.listResolvedSince).toHaveBeenCalledWith('conv-1', new Date('2026-11-30T12:00:00.000Z'))
            expect(runner.runTurn.mock.calls[0][0].userText).toContain('ações desde a última mensagem: "Registrar 45" (confirmada)')
        })

        it('erro do provedor vira evento de erro e nada é gravado', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(conversationRow())
            runner.runTurn.mockRejectedValue(new AssistantProviderError('INVALID_KEY', 'Chave recusada'))

            const session = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })
            const { events, emit } = collect()
            await session.run(emit, new AbortController().signal)

            expect(events.at(-1)).toEqual({ type: 'error', code: 'INVALID_KEY', message: 'Chave recusada' })
            expect(repo.saveConversationTurn).not.toHaveBeenCalled()
            // Conversa vazia (primeiro turno) é apagada; conversa com histórico fica.
            expect(repo.deleteConversation).toHaveBeenCalledWith('conv-1')
            repo.deleteConversation.mockClear()
            repo.findConversation.mockResolvedValue(conversationRow({ transcript: [{ id: 'u', role: 'user', text: 'x', at: '2026-11-30T12:00:00.000Z' }] }))
            const second = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })
            await second.run(() => { }, new AbortController().signal)
            expect(repo.deleteConversation).not.toHaveBeenCalled()
        })

        it('não deixa duas respostas ao mesmo tempo na mesma conversa', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(conversationRow())
            runner.runTurn.mockResolvedValue({ messages: [], text: '', stop: 'end' })

            const first = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'a' })
            await expect(sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'b' })).rejects.toMatchObject({ statusCode: 409 })
            await first.run(() => { }, new AbortController().signal)
            // Depois que termina, libera.
            const again = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'c' })
            await again.run(() => { }, new AbortController().signal)
        })

        it('depois da resposta, a IA resume o assunto no título (o "done" sai antes)', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.createConversation.mockResolvedValue(conversationRow())
            runner.runTurn.mockResolvedValue({ messages: [], text: 'Em mercado foram R$ 820.', stop: 'end' })
            const order: string[] = []
            runner.complete = vi.fn(async (args) => {
                order.push('complete')
                expect(args.model).toBe('claude-opus-5-5')
                expect(args.prompt).toContain('Pessoa: quanto gastei com mercado?')
                expect(args.prompt).toContain('Assistente: Em mercado foram R$ 820.')
                return '"Gastos com mercado."'
            })

            const session = await sut.prepareChat('user-1', 'acc-1', { message: 'quanto gastei com mercado?' })
            await session.run((e) => order.push(e.type), new AbortController().signal)

            expect(order.slice(-2)).toEqual(['done', 'complete'])
            expect(repo.updateConversationTitle).toHaveBeenCalledWith('conv-1', 'Gastos com mercado')
        })

        it('título: falha do provedor não estraga a resposta, e depois da 3ª mensagem não refaz', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            runner.runTurn.mockResolvedValue({ messages: [], text: 'ok', stop: 'end' })
            runner.complete = vi.fn().mockRejectedValue(new Error('503'))
            repo.findConversation.mockResolvedValue(conversationRow({ title: 'oi' }))
            const first = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })
            const { events, emit } = collect()
            await first.run(emit, new AbortController().signal)
            expect(events.at(-1)).toEqual({ type: 'done', stop: 'end' })
            expect(repo.updateConversationTitle).not.toHaveBeenCalled()

            vi.mocked(runner.complete!).mockClear()
            const turn = (n: number) => [
                { id: `u${n}`, role: 'user', text: `pergunta ${n}`, at: '2026-11-30T09:00:00.000Z' },
                { id: `a${n}`, role: 'assistant', text: `resposta ${n}`, at: '2026-11-30T09:00:01.000Z' },
            ]
            repo.findConversation.mockResolvedValue(conversationRow({ title: 'Já resumido', transcript: [...turn(1), ...turn(2), ...turn(3)] }))
            const fourth = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'mais uma' })
            await fourth.run(() => { }, new AbortController().signal)
            expect(runner.complete).not.toHaveBeenCalled()
        })

        it('outra gravação no meio (versão mudou) vira CONVERSATION_BUSY', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(conversationRow())
            runner.runTurn.mockResolvedValue({ messages: [], text: 'x', stop: 'end' })
            repo.saveConversationTurn.mockResolvedValue(false)
            const session = await sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })
            const { events, emit } = collect()
            await session.run(emit, new AbortController().signal)
            expect(events.at(-1)).toMatchObject({ type: 'error', code: 'CONVERSATION_BUSY' })
        })

        it('conversa de outra pessoa ou de outra conta não abre', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(conversationRow({ ownerId: 'outra' }))
            await expect(sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })).rejects.toMatchObject({ statusCode: 404 })
            repo.findConversation.mockResolvedValue(conversationRow({ accountId: 'casal' }))
            await expect(sut.getConversation('user-1', 'acc-1', 'conv-1')).rejects.toMatchObject({ statusCode: 404 })
        })

        it('conversa com outro provedor ou longa demais pede conversa nova', async () => {
            repo.findConnection.mockResolvedValue(connectionRow())
            repo.findConversation.mockResolvedValue(conversationRow({ provider: 'OPENAI' }))
            await expect(sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })).rejects.toThrow(/outro provedor/)
            repo.findConversation.mockResolvedValue(conversationRow({ messages: [{ content: 'x'.repeat(MAX_HISTORY_CHARS) }] }))
            await expect(sut.prepareChat('user-1', 'acc-1', { conversationId: 'conv-1', message: 'oi' })).rejects.toThrow(/longa demais/)
        })
    })

    describe('ações', () => {
        const action = (over: Record<string, unknown> = {}) =>
            ({
                id: 'act-1',
                conversationId: 'conv-1',
                toolName: 'criar_lancamento',
                input: { amount: 45 },
                summary: 'Registrar 45',
                status: 'PENDING',
                error: null,
                createdAt: new Date(),
                conversation: conversationRow(),
                ...over,
            }) as any

        it('confirmar aplica uma vez com o payload gravado', async () => {
            repo.findAction.mockResolvedValue(action())
            repo.finishAction.mockResolvedValue(action({ status: 'CONFIRMED' }))
            const view = await sut.confirmAction('user-1', 'acc-1', 'act-1')
            expect(repo.claimAction).toHaveBeenCalledWith('act-1', 'CONFIRMED')
            expect(writeTool.apply).toHaveBeenCalledWith(ctx, { amount: 45 })
            expect(repo.finishAction).toHaveBeenCalledWith('act-1', { status: 'CONFIRMED', result: { lancamento_id: 'tx-1' } })
            expect(view.status).toBe('CONFIRMED')
        })

        it('segundo clique (já reivindicada) não aplica de novo', async () => {
            repo.findAction.mockResolvedValue(action())
            repo.claimAction.mockResolvedValue(false)
            await sut.confirmAction('user-1', 'acc-1', 'act-1')
            expect(writeTool.apply).not.toHaveBeenCalled()
        })

        it('falha ao aplicar vira FAILED com a mensagem de negócio', async () => {
            repo.findAction.mockResolvedValue(action())
            vi.mocked(writeTool.apply).mockRejectedValueOnce(Object.assign(new Error('Categoria não encontrada'), { statusCode: 404 }))
            repo.finishAction.mockResolvedValue(action({ status: 'FAILED', error: 'Categoria não encontrada' }))
            const view = await sut.confirmAction('user-1', 'acc-1', 'act-1')
            expect(repo.finishAction).toHaveBeenCalledWith('act-1', { status: 'FAILED', error: 'Categoria não encontrada' })
            expect(view.status).toBe('FAILED')
        })

        it('proposta expirada não aplica', async () => {
            repo.findAction.mockResolvedValue(action({ createdAt: new Date(Date.now() - ACTION_TTL_MS - 1000) }))
            await expect(sut.confirmAction('user-1', 'acc-1', 'act-1')).rejects.toMatchObject({ statusCode: 410 })
            expect(writeTool.apply).not.toHaveBeenCalled()
        })

        it('ação de outra pessoa não é encontrada', async () => {
            repo.findAction.mockResolvedValue(action({ conversation: conversationRow({ ownerId: 'outra' }) }))
            await expect(sut.confirmAction('user-1', 'acc-1', 'act-1')).rejects.toMatchObject({ statusCode: 404 })
            await expect(sut.rejectAction('user-1', 'acc-1', 'act-1')).rejects.toMatchObject({ statusCode: 404 })
        })
    })
})
