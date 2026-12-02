import { describe, it, expect, vi } from 'vitest'
import OpenAI from 'openai'
import { OpenAICompatibleRunner, translateOpenAIError } from '../runners/openai.runner'
import { AssistantStreamEvent, RunTurnArgs } from '../types'

type Chunk = { choices: Array<{ delta: any; finish_reason: string | null; index: number }> }

function chunk(delta: any, finish_reason: string | null = null): Chunk {
    return { choices: [{ delta, finish_reason, index: 0 }] }
}

function fakeClient(script: Array<Chunk[] | Error>) {
    const calls: any[] = []
    const client = {
        chat: {
            completions: {
                create: vi.fn(async (params: any) => {
                    calls.push(structuredClone(params))
                    const step = script.shift()
                    if (!step) throw new Error('roteiro acabou')
                    if (step instanceof Error) throw step
                    return (async function* () {
                        for (const c of step) yield c
                    })()
                }),
            },
        },
    }
    return { client: client as unknown as OpenAI, calls }
}

function baseArgs(overrides: Partial<RunTurnArgs> = {}): RunTurnArgs & { events: AssistantStreamEvent[] } {
    const events: AssistantStreamEvent[] = []
    return {
        apiKey: 'sk-x',
        model: 'gpt-x',
        systemPrompt: 'sistema',
        history: [],
        userText: 'quanto gastei?',
        tools: [{ name: 'buscar_lancamentos', description: 'd', inputSchema: { type: 'object', properties: {} } }],
        execute: vi.fn(async () => ({ content: '{"soma":50}', isError: false })),
        emit: (e) => events.push(e),
        signal: new AbortController().signal,
        maxRounds: 4,
        events,
        ...overrides,
    }
}

describe('OpenAICompatibleRunner', () => {
    it('junta os pedaços do tool call, executa e devolve o histórico no formato da OpenAI', async () => {
        const { client, calls } = fakeClient([
            [
                chunk({ role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'buscar_', arguments: '{"tex' } }] }),
                chunk({ tool_calls: [{ index: 0, function: { name: 'lancamentos', arguments: 'to":"ifood"}' } }] }),
                chunk({}, 'tool_calls'),
            ],
            [chunk({ content: 'Você gastou ' }), chunk({ content: 'R$ 50.' }), chunk({}, 'stop')],
        ])
        const args = baseArgs()
        const result = await new OpenAICompatibleRunner({ providerLabel: 'OpenAI' }, () => client).runTurn(args)

        expect(args.execute).toHaveBeenCalledWith('buscar_lancamentos', { texto: 'ifood' })
        expect(result.stop).toBe('end')
        expect(result.text).toBe('Você gastou R$ 50.')
        expect(result.messages).toEqual([
            { role: 'user', content: 'quanto gastei?' },
            {
                role: 'assistant',
                content: null,
                tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'buscar_lancamentos', arguments: '{"texto":"ifood"}' } }],
            },
            { role: 'tool', tool_call_id: 'call_1', content: '{"soma":50}' },
            { role: 'assistant', content: 'Você gastou R$ 50.' },
        ])
        // O system vai em todo pedido, fora do histórico gravado.
        expect(calls[0].messages[0]).toEqual({ role: 'system', content: 'sistema' })
        expect(calls[0].stream).toBe(true)
        expect(calls[0].max_tokens).toBeUndefined()
    })

    it('argumento que não é JSON volta como erro para o modelo, sem rodar a tool', async () => {
        const { client } = fakeClient([
            [chunk({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'buscar_lancamentos', arguments: '{quebrado' } }] }, 'tool_calls')],
            [chunk({ content: 'ok' }, 'stop')],
        ])
        const args = baseArgs()
        const result = await new OpenAICompatibleRunner({ providerLabel: 'OpenAI' }, () => client).runTurn(args)
        expect(args.execute).not.toHaveBeenCalled()
        expect((result.messages[2] as any).content).toContain('INVALID_JSON')
    })

    it('inventa id quando o provedor não manda', async () => {
        const { client } = fakeClient([
            [chunk({ tool_calls: [{ index: 0, function: { name: 'buscar_lancamentos', arguments: '{}' } }] }, 'tool_calls')],
            [chunk({ content: 'ok' }, 'stop')],
        ])
        const result = await new OpenAICompatibleRunner({ providerLabel: 'Gemini' }, () => client).runTurn(baseArgs())
        expect((result.messages[1] as any).tool_calls[0].id).toBe('call_0_0')
        expect((result.messages[2] as any).tool_call_id).toBe('call_0_0')
    })

    it('Gemini: chamada sem index e com finish "stop" roda a tool e devolve a assinatura no pedido seguinte', async () => {
        // Formato real do endpoint compatível do Gemini: cada chamada vem inteira,
        // sem `index`, com thought_signature em extra_content, e termina em "stop".
        const extra = { google: { thought_signature: 'assinatura-abc' } }
        const { client, calls } = fakeClient([
            [
                chunk({ role: 'assistant', tool_calls: [{ extra_content: extra, id: 'g1', type: 'function', function: { name: 'buscar_lancamentos', arguments: '{}' } }] }),
                chunk({ role: 'assistant' }, 'stop'),
            ],
            [chunk({ content: 'Tudo certo.' }, 'stop')],
        ])
        const args = baseArgs()
        const result = await new OpenAICompatibleRunner({ providerLabel: 'Gemini' }, () => client).runTurn(args)

        expect(args.execute).toHaveBeenCalledWith('buscar_lancamentos', {})
        expect(result.text).toBe('Tudo certo.')
        const sentCall = calls[1].messages.find((m: any) => m.role === 'assistant').tool_calls[0]
        expect(sentCall).toEqual({ id: 'g1', type: 'function', function: { name: 'buscar_lancamentos', arguments: '{}' }, extra_content: extra })
    })

    it('Gemini: duas chamadas sem index no mesmo pedaço viram duas tools', async () => {
        const { client } = fakeClient([
            [
                chunk({
                    tool_calls: [
                        { id: 'a', type: 'function', function: { name: 'buscar_lancamentos', arguments: '{"texto":"x"}' } },
                        { id: 'b', type: 'function', function: { name: 'buscar_lancamentos', arguments: '{"texto":"y"}' } },
                    ],
                }, 'stop'),
            ],
            [chunk({ content: 'ok' }, 'stop')],
        ])
        const args = baseArgs()
        await new OpenAICompatibleRunner({ providerLabel: 'Gemini' }, () => client).runTurn(args)
        expect(args.execute).toHaveBeenCalledTimes(2)
    })

    it('resposta cortada no meio de um tool call não executa nada', async () => {
        const { client } = fakeClient([[chunk({ tool_calls: [{ index: 0, id: 'c1', function: { name: 'buscar_lancamentos', arguments: '{"te' } }] }, 'length')]])
        const args = baseArgs()
        const result = await new OpenAICompatibleRunner({ providerLabel: 'OpenAI' }, () => client).runTurn(args)
        expect(result.stop).toBe('max_tokens')
        expect(args.execute).not.toHaveBeenCalled()
        expect(result.messages).toHaveLength(1)
    })

    it('chave recusada vira INVALID_KEY com o nome do provedor', async () => {
        const error = new OpenAI.AuthenticationError(401, { message: 'bad key' }, 'bad key', new Headers())
        const { client } = fakeClient([error])
        await expect(new OpenAICompatibleRunner({ providerLabel: 'OpenRouter' }, () => client).runTurn(baseArgs())).rejects.toMatchObject({
            code: 'INVALID_KEY',
            message: expect.stringContaining('OpenRouter'),
        })
        expect(translateOpenAIError(new Error('x'), 'X')).toBeNull()
    })

    it('limite ou falta de crédito vira PROVIDER_RATE_LIMIT', async () => {
        const error = new OpenAI.RateLimitError(429, { message: 'quota' }, 'quota', new Headers())
        expect(translateOpenAIError(error, 'OpenAI')?.code).toBe('PROVIDER_RATE_LIMIT')
    })
})
