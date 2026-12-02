import OpenAI from 'openai'
import type {
    ChatCompletionAssistantMessageParam,
    ChatCompletionMessageParam,
    ChatCompletionTool,
} from 'openai/resources/chat/completions/completions'
import { AssistantProviderError, RunTurnArgs, RunTurnResult, TurnRunner, TurnStop } from '../types'

// Loop de tools na API de chat da OpenAI. Atende OpenAI, OpenRouter e o
// endpoint compatível do Gemini (muda só o baseURL). Sem max_tokens nem
// temperature: cada modelo tem regras diferentes para esses campos e o padrão
// do provedor serve para conversa.

export function translateOpenAIError(error: unknown, providerLabel: string): AssistantProviderError | null {
    // A tela mostra uma frase genérica; o log guarda o status e o motivo do
    // provedor para dar para investigar (a mensagem do provedor não traz a chave).
    if (error instanceof OpenAI.APIError) {
        console.warn(`[assistant] ${providerLabel} respondeu ${error.status ?? 'sem status'}: ${error.message}`)
    }
    if (error instanceof OpenAI.AuthenticationError || error instanceof OpenAI.PermissionDeniedError) {
        return new AssistantProviderError('INVALID_KEY', `A chave do ${providerLabel} foi recusada. Confira ou troque a chave nas configurações do assistente.`)
    }
    if (error instanceof OpenAI.RateLimitError) {
        return new AssistantProviderError(
            'PROVIDER_RATE_LIMIT',
            `O ${providerLabel} recusou por limite ou falta de créditos na sua conta. Confira o saldo no site do provedor e tente de novo.`,
        )
    }
    if (error instanceof OpenAI.NotFoundError) {
        return new AssistantProviderError('PROVIDER_ERROR', 'Esse modelo não está disponível para a sua chave. Escolha outro nas configurações do assistente.')
    }
    if (error instanceof OpenAI.BadRequestError) {
        return new AssistantProviderError('PROVIDER_ERROR', `O ${providerLabel} recusou o pedido: ${error.message}`)
    }
    if (error instanceof OpenAI.APIConnectionError) {
        return new AssistantProviderError('PROVIDER_ERROR', `Não consegui falar com o ${providerLabel} agora. Tente de novo.`)
    }
    if (error instanceof OpenAI.APIError) {
        return new AssistantProviderError('PROVIDER_ERROR', `O ${providerLabel} está com instabilidade. Tente de novo em instantes.`)
    }
    return null
}

interface PendingToolCall {
    id: string
    name: string
    arguments: string
    extraContent?: unknown
}

export class OpenAICompatibleRunner implements TurnRunner {
    constructor(
        private options: { baseURL?: string; providerLabel: string },
        private createClient: (apiKey: string, baseURL?: string) => OpenAI = (apiKey, baseURL) => new OpenAI({ apiKey, baseURL, maxRetries: 2 }),
    ) { }

    // Sem max_tokens pelo mesmo motivo do loop: modelos com raciocínio gastariam
    // o limite pensando e voltariam vazios.
    async complete(args: { apiKey: string; model: string; system: string; prompt: string }): Promise<string> {
        const response = await this.createClient(args.apiKey, this.options.baseURL).chat.completions.create({
            model: args.model,
            messages: [
                { role: 'system', content: args.system },
                { role: 'user', content: args.prompt },
            ],
        })
        return response.choices[0]?.message?.content ?? ''
    }

    async runTurn(args: RunTurnArgs): Promise<RunTurnResult> {
        const client = this.createClient(args.apiKey, this.options.baseURL)
        const tools: ChatCompletionTool[] = args.tools.map((tool) => ({
            type: 'function',
            function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
        }))

        const messages: ChatCompletionMessageParam[] = [...(args.history as ChatCompletionMessageParam[]), { role: 'user', content: args.userText }]
        let committed = messages.length
        let fullText = ''
        let stop: TurnStop = 'max_rounds'

        for (let round = 0; round < args.maxRounds; round++) {
            let roundText = ''
            let finishReason: string | null = null
            const calls: PendingToolCall[] = []

            try {
                const stream = await client.chat.completions.create(
                    {
                        model: args.model,
                        messages: [{ role: 'system', content: args.systemPrompt }, ...messages],
                        tools,
                        stream: true,
                    },
                    { signal: args.signal },
                )

                for await (const chunk of stream) {
                    const choice = chunk.choices[0]
                    if (!choice) continue
                    const delta = choice.delta
                    if (delta?.content) {
                        if (!roundText && fullText) {
                            args.emit({ type: 'text', delta: '\n\n' })
                            fullText += '\n\n'
                        }
                        roundText += delta.content
                        fullText += delta.content
                        args.emit({ type: 'text', delta: delta.content })
                    }
                    for (const call of delta?.tool_calls ?? []) {
                        // O Gemini manda cada chamada inteira num pedaço só e sem
                        // `index`: aí ela ocupa a próxima posição livre.
                        const position = typeof call.index === 'number' ? call.index : calls.length
                        const slot = (calls[position] ??= { id: '', name: '', arguments: '' })
                        if (call.id) slot.id = call.id
                        if (call.function?.name) slot.name += call.function.name
                        if (call.function?.arguments) slot.arguments += call.function.arguments
                        // Assinatura do raciocínio do Gemini: precisa voltar junto
                        // com a chamada no pedido seguinte (no Gemini 3, obrigatório).
                        const extra = (call as { extra_content?: unknown }).extra_content
                        if (extra) slot.extraContent = extra
                    }
                    if (choice.finish_reason) finishReason = choice.finish_reason
                }
            } catch (error) {
                if (error instanceof OpenAI.APIUserAbortError || args.signal.aborted) {
                    return { messages: messages.slice(0, committed), text: fullText, stop: 'aborted' }
                }
                throw translateOpenAIError(error, this.options.providerLabel) ?? error
            }

            const toolCalls = calls.filter(Boolean)

            if (finishReason === 'length' && toolCalls.length > 0) {
                stop = 'max_tokens'
                break
            }
            if (finishReason === 'content_filter' && !roundText && toolCalls.length === 0) {
                stop = 'refusal'
                break
            }

            const assistant: ChatCompletionAssistantMessageParam = { role: 'assistant', content: roundText || null }
            if (toolCalls.length > 0) {
                assistant.tool_calls = toolCalls.map((call, index) => ({
                    // Alguns provedores compatíveis não mandam id: inventa um estável.
                    id: call.id || `call_${round}_${index}`,
                    type: 'function' as const,
                    function: { name: call.name, arguments: call.arguments || '{}' },
                    ...(call.extraContent ? { extra_content: call.extraContent } : {}),
                }))
            }
            messages.push(assistant)

            if (toolCalls.length === 0) {
                committed = messages.length
                stop = finishReason === 'length' ? 'max_tokens' : 'end'
                break
            }

            for (const [index, call] of toolCalls.entries()) {
                let input: unknown
                let execution
                try {
                    input = call.arguments ? JSON.parse(call.arguments) : {}
                    execution = await args.execute(call.name, input)
                } catch {
                    execution = { content: JSON.stringify({ INVALID_JSON: call.arguments }), isError: true }
                }
                messages.push({ role: 'tool', tool_call_id: assistant.tool_calls![index].id, content: execution.content })
            }
            committed = messages.length

            if (args.signal.aborted) return { messages: messages.slice(0, committed), text: fullText, stop: 'aborted' }
        }

        return { messages: messages.slice(0, committed), text: fullText, stop }
    }
}
