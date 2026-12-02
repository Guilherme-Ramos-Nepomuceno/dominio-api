import { describe, it, expect, vi } from 'vitest'
import Anthropic from '@anthropic-ai/sdk'
import { AnthropicRunner, sanitizeForHistory, supportsServerFallback, toolUsesToRun, translateAnthropicError } from '../runners/anthropic.runner'
import { AssistantProviderError, AssistantStreamEvent, RunTurnArgs } from '../types'

// Cliente falso: cada chamada a stream() devolve a próxima resposta roteirizada.
type Scripted = { text?: string; message: any } | { error: unknown }

function fakeClient(script: Scripted[]) {
    const calls: any[] = []
    const client = {
        beta: {
            messages: {
                stream: vi.fn((params: any) => {
                    calls.push(structuredClone(params))
                    const step = script.shift()
                    if (!step) throw new Error('roteiro acabou')
                    let onText: ((d: string) => void) | null = null
                    return {
                        on(event: string, fn: (d: string) => void) {
                            if (event === 'text') onText = fn
                            return this
                        },
                        async finalMessage() {
                            if ('error' in step) throw step.error
                            if (step.text) onText?.(step.text)
                            return step.message
                        },
                    }
                }),
            },
        },
    }
    return { client: client as unknown as Anthropic, calls }
}

function baseArgs(overrides: Partial<RunTurnArgs> = {}): RunTurnArgs & { events: AssistantStreamEvent[] } {
    const events: AssistantStreamEvent[] = []
    return {
        apiKey: 'sk-ant-x',
        model: 'claude-opus-5-5',
        systemPrompt: 'sistema',
        history: [],
        userText: '[Contexto] quanto gastei?',
        tools: [{ name: 'resumo_do_mes', description: 'd', inputSchema: { type: 'object', properties: {} } }],
        execute: vi.fn(async () => ({ content: '{"despesas":100}', isError: false })),
        emit: (e) => events.push(e),
        signal: new AbortController().signal,
        maxRounds: 4,
        events,
        ...overrides,
    }
}

const toolUse = (id: string, name = 'resumo_do_mes', input: unknown = {}) => ({ type: 'tool_use', id, name, input })
const thinking = { type: 'thinking', thinking: '', signature: 'sig' }

describe('AnthropicRunner', () => {
    it('roda o loop de tools e devolve o histórico completo, só crescendo', async () => {
        const { client, calls } = fakeClient([
            { text: 'Vou olhar.', message: { stop_reason: 'tool_use', content: [thinking, { type: 'text', text: 'Vou olhar.' }, toolUse('t1')] } },
            { text: 'Você gastou R$ 100.', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Você gastou R$ 100.' }] } },
        ])
        const runner = new AnthropicRunner(() => client)
        const args = baseArgs()
        const result = await runner.runTurn(args)

        expect(result.stop).toBe('end')
        expect(result.text).toBe('Vou olhar.\n\nVocê gastou R$ 100.')
        expect(result.messages).toHaveLength(4)
        // O raciocínio volta igual no histórico.
        expect((result.messages[1] as any).content[0]).toEqual(thinking)
        expect((result.messages[2] as any).content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1', content: '{"despesas":100}' })
        expect(args.execute).toHaveBeenCalledWith('resumo_do_mes', {})

        // Parâmetros do pedido: raciocínio adaptativo com drop_block, fallback e cache.
        expect(calls[0]).toMatchObject({
            model: 'claude-opus-5-5',
            system: 'sistema',
            thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
            output_config: { effort: 'medium' },
            cache_control: { type: 'ephemeral' },
            fallbacks: 'default',
            betas: ['thinking-binding-controls-2026-08-01', 'server-side-fallback-2026-07-01'],
        })
        expect(calls[0].tools[0]).toMatchObject({ name: 'resumo_do_mes', eager_input_streaming: true })
        // A segunda chamada leva o histórico da primeira (prefixo igual).
        expect(calls[1].messages.slice(0, 1)).toEqual(calls[0].messages)
        expect(args.events.filter((e) => e.type === 'text').map((e: any) => e.delta).join('')).toBe(result.text)
    })

    it('não manda fallback nem beta de fallback para o Haiku', async () => {
        const { client, calls } = fakeClient([{ message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'oi' }] } }])
        await new AnthropicRunner(() => client).runTurn(baseArgs({ model: 'claude-haiku-5-5' }))
        expect(calls[0].fallbacks).toBeUndefined()
        expect(calls[0].betas).toEqual(['thinking-binding-controls-2026-08-01'])
        expect(supportsServerFallback('claude-sonnet-5-5')).toBe(true)
    })

    it('recusa: para sem rodar tools e sem gravar a resposta recusada', async () => {
        const { client } = fakeClient([{ message: { stop_reason: 'refusal', content: [toolUse('t1')] } }])
        const args = baseArgs()
        const result = await new AnthropicRunner(() => client).runTurn(args)
        expect(result.stop).toBe('refusal')
        expect(args.execute).not.toHaveBeenCalled()
        expect(result.messages).toHaveLength(1) // só a mensagem da pessoa
    })

    it('max_tokens com pedido de tool não executa a tool cortada', async () => {
        const { client } = fakeClient([{ message: { stop_reason: 'max_tokens', content: [toolUse('t1')] } }])
        const args = baseArgs()
        const result = await new AnthropicRunner(() => client).runTurn(args)
        expect(result.stop).toBe('max_tokens')
        expect(args.execute).not.toHaveBeenCalled()
        expect(result.messages).toHaveLength(1)
    })

    it('para no limite de rodadas num ponto consistente', async () => {
        const { client } = fakeClient([
            { message: { stop_reason: 'tool_use', content: [toolUse('t1')] } },
            { message: { stop_reason: 'tool_use', content: [toolUse('t2')] } },
        ])
        const result = await new AnthropicRunner(() => client).runTurn(baseArgs({ maxRounds: 2 }))
        expect(result.stop).toBe('max_rounds')
        // usuário, assistente(t1), resultados, assistente(t2), resultados
        expect(result.messages).toHaveLength(5)
        expect((result.messages[4] as any).role).toBe('user')
    })

    it('interrupção devolve só o que já estava consistente', async () => {
        const abort = new AbortController()
        const { client } = fakeClient([
            { message: { stop_reason: 'tool_use', content: [toolUse('t1')] } },
            { error: new Anthropic.APIUserAbortError() },
        ])
        const result = await new AnthropicRunner(() => client).runTurn(baseArgs({ signal: abort.signal }))
        expect(result.stop).toBe('aborted')
        expect(result.messages).toHaveLength(3)
    })

    it('refaz o turno quando a entrada da tool veio ilegível', async () => {
        const { client, calls } = fakeClient([
            { error: new SyntaxError('JSON inválido') },
            { message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] } },
        ])
        const result = await new AnthropicRunner(() => client).runTurn(baseArgs())
        expect(result.stop).toBe('end')
        expect(calls).toHaveLength(2)
    })

    it('erro de autenticação vira INVALID_KEY', async () => {
        const auth = new Anthropic.AuthenticationError(401, { error: { message: 'invalid x-api-key' } }, 'invalid x-api-key', new Headers())
        const { client } = fakeClient([{ error: auth }])
        await expect(new AnthropicRunner(() => client).runTurn(baseArgs())).rejects.toMatchObject({ code: 'INVALID_KEY' })
        expect(translateAnthropicError(new Error('x'))).toBeNull()
        expect(translateAnthropicError(auth)).toBeInstanceOf(AssistantProviderError)
    })
})

describe('fallback no meio da resposta', () => {
    const content: any[] = [
        thinking,
        { type: 'text', text: 'Começo do modelo que recusou ' },
        toolUse('velho'),
        { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
        { type: 'thinking', thinking: '', signature: 'novo' },
        toolUse('novo'),
    ]

    it('tira raciocínio e tools de antes do bloco fallback do histórico', () => {
        const kept = sanitizeForHistory(content).map((b: any) => b.type)
        expect(kept).toEqual(['text', 'fallback', 'thinking', 'tool_use'])
    })

    it('só executa os pedidos de tool depois do fallback', () => {
        expect(toolUsesToRun(content).map((t) => t.id)).toEqual(['novo'])
    })

    it('sem fallback, o conteúdo volta igual', () => {
        const plain: any[] = [thinking, toolUse('a')]
        expect(sanitizeForHistory(plain)).toBe(plain)
    })
})
