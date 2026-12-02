import { z } from 'zod'
import { AssistantTool, ExecuteTool, ProposeAction, ToolContext, ToolSpec } from './types'

// Tool do registro → definição que vai para o provedor. Sai do zod (a mesma
// validação que roda antes de executar), sem `$schema`. O endpoint do Gemini
// compatível com a OpenAI aceita um subconjunto do JSON Schema, então lá
// tiramos também `additionalProperties`.
export function toToolSpec(tool: AssistantTool, options: { stripAdditionalProperties?: boolean } = {}): ToolSpec {
    const schema = z.toJSONSchema(tool.input) as Record<string, unknown>
    return {
        name: tool.name,
        description: tool.description,
        inputSchema: clean(schema, options.stripAdditionalProperties ?? false) as Record<string, unknown>,
    }
}

function clean(node: unknown, stripAdditional: boolean): unknown {
    if (Array.isArray(node)) return node.map((item) => clean(item, stripAdditional))
    if (!node || typeof node !== 'object') return node
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) {
        if (key === '$schema') continue
        if (stripAdditional && key === 'additionalProperties') continue
        out[key] = clean(value, stripAdditional)
    }
    return out
}

// Resultado de tool grande custa caro na chave da pessoa e enche o contexto:
// corta com um aviso para o modelo pedir um filtro melhor.
export const MAX_TOOL_RESULT_CHARS = 24_000

export function serializeToolResult(result: unknown): string {
    const json = JSON.stringify(result ?? null)
    if (json.length <= MAX_TOOL_RESULT_CHARS) return json
    return JSON.stringify({
        aviso: 'Resultado grande demais e cortado. Peça de novo com filtros (período, categoria, texto, limite).',
        parcial: json.slice(0, MAX_TOOL_RESULT_CHARS),
    })
}

export interface ExecutorOptions {
    onStart?: (tool: AssistantTool) => void
    onEnd?: (tool: AssistantTool, ok: boolean) => void
    // App: escrita vira proposta (a pessoa confirma). Sem isso, aplica direto (MCP).
    propose?: ProposeAction
}

// Roda uma tool de escrita já com o payload conferido (ou só a propõe).
async function runWrite(tool: Extract<AssistantTool, { kind: 'write' }>, ctx: ToolContext, input: unknown, propose?: ProposeAction) {
    const { summary, payload } = await tool.prepare(ctx, input)
    if (!propose) {
        const result = await tool.apply(ctx, payload)
        return { feito: summary, resultado: result }
    }
    const action = await propose(tool.name, payload, summary)
    return {
        status: 'aguardando_confirmacao',
        acao_id: action.id,
        resumo: summary,
        instrucao: 'A pessoa vê um botão Confirmar no app. Nada mudou ainda.',
    }
}

// Valida a entrada com o zod da tool e roda. Erro de validação ou da própria
// tool volta para o modelo como resultado com erro (ele pode corrigir e tentar
// de novo); nunca derruba a conversa.
export function createExecutor(tools: AssistantTool[], ctx: ToolContext, hooks: ExecutorOptions = {}): ExecuteTool {
    const byName = new Map(tools.map((tool) => [tool.name, tool]))

    return async (name, rawInput) => {
        const tool = byName.get(name)
        if (!tool) return { content: JSON.stringify({ erro: `Ferramenta desconhecida: ${name}` }), isError: true }

        const parsed = tool.input.safeParse(rawInput ?? {})
        if (!parsed.success) {
            return {
                content: JSON.stringify({
                    erro: 'Parâmetros inválidos',
                    detalhes: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`),
                    recebido: rawInput ?? null,
                }),
                isError: true,
            }
        }

        hooks.onStart?.(tool)
        try {
            const result = tool.kind === 'read' ? await tool.run(ctx, parsed.data) : await runWrite(tool, ctx, parsed.data, hooks.propose)
            hooks.onEnd?.(tool, true)
            return { content: serializeToolResult(result), isError: false }
        } catch (error: any) {
            hooks.onEnd?.(tool, false)
            // Erro de negócio (AppError, 404...) é útil para o modelo; erro
            // inesperado vai pro log e sai genérico.
            const message = typeof error?.statusCode === 'number' ? error.message : 'Erro ao consultar os dados.'
            if (typeof error?.statusCode !== 'number') console.error('[assistant] tool falhou', name, error)
            return { content: JSON.stringify({ erro: message }), isError: true }
        }
    }
}
