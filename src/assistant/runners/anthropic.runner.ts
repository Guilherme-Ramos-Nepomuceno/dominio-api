import Anthropic from '@anthropic-ai/sdk'
import type {
    BetaContentBlock,
    BetaContentBlockParam,
    BetaMessage,
    BetaMessageParam,
    BetaToolResultBlockParam,
    BetaToolUnion,
} from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { AssistantProviderError, RunTurnArgs, RunTurnResult, TurnRunner, TurnStop } from '../types'

// Loop de tools do Claude com o SDK oficial (beta messages, streaming).
//
// - Histórico só cresce: o conteúdo de cada resposta volta igual (blocos de
//   raciocínio inclusos). `drop_block` evita um 400 se algo ainda assim mudar.
// - Recusa: `fallbacks: "default"` deixa a API repetir num modelo reserva.
//   Haiku não tem fallback do lado do servidor.
// - Entrada de tool chega em streaming (`eager_input_streaming`), então é
//   validada (zod, no executor) antes de rodar; turno cortado por max_tokens ou
//   recusa nunca executa tools.

const THINKING_BINDING_BETA = 'thinking-binding-controls-2026-08-01'
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'
const MAX_TOKENS = 32_000
const MAX_JSON_RETRIES = 2

export function supportsServerFallback(model: string): boolean {
    return model === 'claude-opus-5-5' || model === 'claude-sonnet-5-5'
}

// Depois de um fallback no meio da resposta, o que veio antes do último bloco
// `fallback` (raciocínio, pedidos de tool) não pode voltar no histórico; o
// texto e o próprio bloco `fallback` ficam onde estão.
export function sanitizeForHistory(content: BetaContentBlock[]): BetaContentBlockParam[] {
    const lastFallback = findLastFallbackIndex(content)
    if (lastFallback < 0) return content as unknown as BetaContentBlockParam[]
    return content.filter((block, index) => {
        if (index >= lastFallback) return true
        return block.type === 'text'
    }) as unknown as BetaContentBlockParam[]
}

// Só os pedidos de tool depois do último `fallback` valem (os de antes eram do
// modelo que recusou e nunca terminaram).
export function toolUsesToRun(content: BetaContentBlock[]) {
    const start = findLastFallbackIndex(content) + 1
    return content.slice(start).filter((block): block is Extract<BetaContentBlock, { type: 'tool_use' }> => block.type === 'tool_use')
}

function findLastFallbackIndex(content: BetaContentBlock[]): number {
    for (let i = content.length - 1; i >= 0; i--) {
        if ((content[i] as { type: string }).type === 'fallback') return i
    }
    return -1
}

export function translateAnthropicError(error: unknown): AssistantProviderError | null {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        return new AssistantProviderError('INVALID_KEY', 'A chave do Claude foi recusada. Confira ou troque a chave nas configurações do assistente.')
    }
    if (error instanceof Anthropic.RateLimitError) {
        return new AssistantProviderError('PROVIDER_RATE_LIMIT', 'O Claude pediu uma pausa (limite da sua conta na Anthropic). Tente de novo em instantes.')
    }
    if (error instanceof Anthropic.NotFoundError) {
        return new AssistantProviderError('PROVIDER_ERROR', 'Esse modelo não está disponível para a sua chave. Escolha outro nas configurações do assistente.')
    }
    if (error instanceof Anthropic.BadRequestError) {
        // Ex: saldo de créditos acabou. A mensagem do provedor ajuda e não traz a chave.
        return new AssistantProviderError('PROVIDER_ERROR', `O Claude recusou o pedido: ${error.message}`)
    }
    if (error instanceof Anthropic.APIConnectionError) {
        return new AssistantProviderError('PROVIDER_ERROR', 'Não consegui falar com o Claude agora. Tente de novo.')
    }
    if (error instanceof Anthropic.APIError) {
        return new AssistantProviderError('PROVIDER_ERROR', 'O Claude está com instabilidade. Tente de novo em instantes.')
    }
    return null
}

export class AnthropicRunner implements TurnRunner {
    constructor(private createClient: (apiKey: string) => Anthropic = (apiKey) => new Anthropic({ apiKey, maxRetries: 2 })) { }

    async complete(args: { apiKey: string; model: string; system: string; prompt: string }): Promise<string> {
        const response = await this.createClient(args.apiKey).messages.create({
            model: args.model,
            max_tokens: 200,
            system: args.system,
            messages: [{ role: 'user', content: args.prompt }],
        })
        return response.content.map((block) => (block.type === 'text' ? block.text : '')).join('')
    }

    async runTurn(args: RunTurnArgs): Promise<RunTurnResult> {
        const client = this.createClient(args.apiKey)
        const fallback = supportsServerFallback(args.model)
        const tools: BetaToolUnion[] = args.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            input_schema: tool.inputSchema as any,
            eager_input_streaming: true,
        }))

        const messages: BetaMessageParam[] = [
            ...(args.history as BetaMessageParam[]),
            { role: 'user', content: [{ type: 'text', text: args.userText }] },
        ]
        // Último ponto em que o histórico está consistente (nunca um tool_use sem resultado).
        let committed = messages.length
        let fullText = ''
        let jsonRetries = 0
        let stop: TurnStop = 'max_rounds'

        for (let round = 0; round < args.maxRounds; ) {
            let roundHasText = false
            const stream = client.beta.messages.stream(
                {
                    model: args.model,
                    max_tokens: MAX_TOKENS,
                    system: args.systemPrompt,
                    messages,
                    tools,
                    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
                    output_config: { effort: 'medium' },
                    cache_control: { type: 'ephemeral' },
                    betas: fallback ? [THINKING_BINDING_BETA, FALLBACK_BETA] : [THINKING_BINDING_BETA],
                    ...(fallback ? { fallbacks: 'default' as const } : {}),
                },
                { signal: args.signal },
            )

            stream.on('text', (delta) => {
                if (!roundHasText && fullText) {
                    args.emit({ type: 'text', delta: '\n\n' })
                    fullText += '\n\n'
                }
                roundHasText = true
                fullText += delta
                args.emit({ type: 'text', delta })
            })

            let message: BetaMessage
            try {
                message = await stream.finalMessage()
                jsonRetries = 0
            } catch (error) {
                if (error instanceof Anthropic.APIUserAbortError || args.signal.aborted) {
                    return { messages: messages.slice(0, committed), text: fullText, stop: 'aborted' }
                }
                if (error instanceof Anthropic.APIError || jsonRetries >= MAX_JSON_RETRIES) {
                    throw translateAnthropicError(error) ?? error
                }
                // Entrada de tool ilegível ou conexão caída no meio: refaz o turno.
                jsonRetries++
                continue
            }

            if (message.stop_reason === 'refusal') {
                stop = 'refusal'
                break
            }

            const toolUses = toolUsesToRun(message.content)

            if (message.stop_reason === 'max_tokens' && toolUses.length > 0) {
                stop = 'max_tokens'
                break
            }

            messages.push({ role: 'assistant', content: sanitizeForHistory(message.content) })

            if (toolUses.length === 0) {
                committed = messages.length
                stop = message.stop_reason === 'max_tokens' ? 'max_tokens' : 'end'
                break
            }

            const results: BetaToolResultBlockParam[] = []
            for (const toolUse of toolUses) {
                const execution = await args.execute(toolUse.name, toolUse.input)
                results.push({
                    type: 'tool_result',
                    tool_use_id: toolUse.id,
                    content: execution.content,
                    ...(execution.isError ? { is_error: true } : {}),
                })
            }
            // Todos os resultados numa mensagem só (senão o modelo para de pedir em paralelo).
            messages.push({ role: 'user', content: results })
            committed = messages.length
            round++

            if (args.signal.aborted) return { messages: messages.slice(0, committed), text: fullText, stop: 'aborted' }
        }

        return { messages: messages.slice(0, committed), text: fullText, stop }
    }
}
