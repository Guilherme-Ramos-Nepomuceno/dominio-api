import { z } from 'zod'

// Tipos do assistente que não dependem de provedor. As tools, o loop de cada
// provedor (src/assistant/runners) e o servidor MCP usam só estes tipos.

export type AiProviderId = 'ANTHROPIC' | 'OPENAI' | 'OPENROUTER' | 'GOOGLE'

// Quem pergunta e sobre qual conta. `accountId` é a conta ativa (pessoal ou a
// do casal, como no resto da API); `baseUserId` é quem fez login.
export interface ToolContext {
    accountId: string
    baseUserId: string
    now: Date
    monthStartDay: number
    // Mês financeiro de hoje (respeita o dia de início do mês da conta).
    currentPeriod: { year: number; month: number }
}

interface ToolBase<I> {
    name: string
    // Rótulo curto para a tela ("Consultando seus gastos…").
    label: string
    description: string
    input: z.ZodType<I>
}

export interface ReadTool<I = any> extends ToolBase<I> {
    kind: 'read'
    run(ctx: ToolContext, input: I): Promise<unknown>
}

// Escrita em dois passos: `prepare` confere tudo (categoria existe, ids são
// da conta...) e monta o resumo que a pessoa lê; `apply` faz a mudança com o
// `payload` já conferido. No app, `apply` só roda no "Confirmar".
export interface WriteTool<I = any, P = any> extends ToolBase<I> {
    kind: 'write'
    prepare(ctx: ToolContext, input: I): Promise<{ summary: string; payload: P }>
    apply(ctx: ToolContext, payload: P): Promise<unknown>
}

export type AssistantTool<I = any> = ReadTool<I> | WriteTool<I>

// Onde a proposta de escrita é gravada (app). Sem isso, `apply` roda direto —
// é o caso do MCP, em que o cliente (Claude, ChatGPT...) já pede a confirmação.
export type ProposeAction = (toolName: string, payload: unknown, summary: string) => Promise<PendingActionView>

// Formato que vai para o provedor (JSON Schema já pronto).
export interface ToolSpec {
    name: string
    description: string
    inputSchema: Record<string, unknown>
}

export interface ToolExecution {
    content: string
    isError: boolean
}

export type ExecuteTool = (name: string, input: unknown) => Promise<ToolExecution>

export interface PendingActionView {
    id: string
    toolName: string
    summary: string
    status: 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'FAILED'
    error?: string | null
}

// Eventos que vão para o app por SSE durante uma resposta.
export type AssistantStreamEvent =
    | { type: 'conversation'; id: string; title: string | null }
    | { type: 'text'; delta: string }
    | { type: 'tool'; name: string; label: string; status: 'start' | 'done' | 'error' }
    | { type: 'action'; action: PendingActionView }
    | { type: 'done'; stop: TurnStop }
    | { type: 'error'; code: AssistantErrorCode; message: string }

export type TurnStop = 'end' | 'max_rounds' | 'refusal' | 'max_tokens' | 'aborted'

export type AssistantErrorCode =
    | 'INVALID_KEY'
    | 'PROVIDER_RATE_LIMIT'
    | 'PROVIDER_ERROR'
    | 'CONVERSATION_BUSY'
    | 'CONVERSATION_TOO_LONG'
    | 'INTERNAL'

export interface RunTurnArgs {
    apiKey: string
    model: string
    systemPrompt: string
    // Histórico no formato nativo do provedor (só cresce).
    history: unknown[]
    userText: string
    tools: ToolSpec[]
    execute: ExecuteTool
    emit: (event: AssistantStreamEvent) => void
    signal: AbortSignal
    maxRounds: number
}

export interface RunTurnResult {
    // Histórico completo depois da resposta (o anterior + o que entrou agora),
    // sempre num ponto consistente: nunca termina num pedido de tool sem resposta.
    messages: unknown[]
    text: string
    stop: TurnStop
}

export interface TurnRunner {
    runTurn(args: RunTurnArgs): Promise<RunTurnResult>
    // Pedido simples, sem tools nem stream (ex: o título da conversa).
    complete?(args: { apiKey: string; model: string; system: string; prompt: string }): Promise<string>
}

// Erro do provedor já traduzido para a pessoa (sem detalhes da chave).
export class AssistantProviderError extends Error {
    constructor(
        public code: AssistantErrorCode,
        message: string,
    ) {
        super(message)
        this.name = 'AssistantProviderError'
    }
}
