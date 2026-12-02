import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import { AppError } from '../../errors/AppError'
import { createExecutor, MAX_TOOL_RESULT_CHARS, serializeToolResult, toToolSpec } from '../tool-schema'
import { ReadTool, ToolContext, WriteTool } from '../types'

const ctx: ToolContext = {
    accountId: 'acc-1',
    baseUserId: 'user-1',
    now: new Date(2026, 10, 30, 10),
    monthStartDay: 1,
    currentPeriod: { year: 2026, month: 11 },
}

const readTool: ReadTool<{ mes?: number }> = {
    name: 'ler',
    label: 'Lendo',
    kind: 'read',
    description: 'lê',
    input: z.object({ mes: z.number().int().min(1).max(12).optional() }),
    run: vi.fn(async (_ctx, input) => ({ ok: true, mes: input.mes ?? null })),
}

function writeTool(): WriteTool<{ valor: number }, { amount: number }> {
    return {
        name: 'escrever',
        label: 'Escrevendo',
        kind: 'write',
        description: 'escreve',
        input: z.object({ valor: z.number().positive() }),
        prepare: vi.fn(async (_ctx, input) => ({ summary: `Gravar ${input.valor}`, payload: { amount: input.valor } })),
        apply: vi.fn(async (_ctx, payload) => ({ gravado: payload.amount })),
    }
}

describe('toToolSpec', () => {
    it('gera JSON Schema sem $schema e mantém additionalProperties por padrão', () => {
        const spec = toToolSpec(readTool)
        expect(spec.name).toBe('ler')
        expect(spec.inputSchema.$schema).toBeUndefined()
        expect(spec.inputSchema.additionalProperties).toBe(false)
        expect((spec.inputSchema.properties as any).mes.type).toBe('integer')
    })

    it('tira additionalProperties para o Gemini', () => {
        const spec = toToolSpec(readTool, { stripAdditionalProperties: true })
        expect(spec.inputSchema.additionalProperties).toBeUndefined()
    })
})

describe('serializeToolResult', () => {
    it('corta resultado grande com aviso', () => {
        const big = { itens: 'x'.repeat(MAX_TOOL_RESULT_CHARS + 10) }
        const parsed = JSON.parse(serializeToolResult(big))
        expect(parsed.aviso).toMatch(/cortado/)
        expect(parsed.parcial.length).toBe(MAX_TOOL_RESULT_CHARS)
    })
})

describe('createExecutor', () => {
    it('devolve erro para ferramenta desconhecida', async () => {
        const execute = createExecutor([readTool], ctx)
        const result = await execute('nao_existe', {})
        expect(result.isError).toBe(true)
        expect(result.content).toMatch(/desconhecida/)
    })

    it('valida a entrada antes de rodar e não chama a tool com entrada inválida', async () => {
        const tool = { ...readTool, run: vi.fn() }
        const execute = createExecutor([tool], ctx)
        const result = await execute('ler', { mes: 13 })
        expect(result.isError).toBe(true)
        expect(JSON.parse(result.content).detalhes[0]).toMatch(/^mes:/)
        expect(tool.run).not.toHaveBeenCalled()
    })

    it('roda tool de leitura e avisa início e fim', async () => {
        const onStart = vi.fn()
        const onEnd = vi.fn()
        const execute = createExecutor([readTool], ctx, { onStart, onEnd })
        const result = await execute('ler', { mes: 3 })
        expect(result).toEqual({ content: JSON.stringify({ ok: true, mes: 3 }), isError: false })
        expect(onStart).toHaveBeenCalledWith(readTool)
        expect(onEnd).toHaveBeenCalledWith(readTool, true)
    })

    it('trata entrada ausente como objeto vazio', async () => {
        const execute = createExecutor([readTool], ctx)
        const result = await execute('ler', undefined)
        expect(result.isError).toBe(false)
    })

    it('escrita com propose só cria a proposta, sem aplicar', async () => {
        const tool = writeTool()
        const propose = vi.fn(async () => ({ id: 'act-1', toolName: 'escrever', summary: 'Gravar 10', status: 'PENDING' as const }))
        const execute = createExecutor([tool], ctx, { propose })
        const result = await execute('escrever', { valor: 10 })
        expect(propose).toHaveBeenCalledWith('escrever', { amount: 10 }, 'Gravar 10')
        expect(tool.apply).not.toHaveBeenCalled()
        expect(JSON.parse(result.content)).toMatchObject({ status: 'aguardando_confirmacao', acao_id: 'act-1' })
    })

    it('escrita sem propose aplica direto (MCP)', async () => {
        const tool = writeTool()
        const execute = createExecutor([tool], ctx)
        const result = await execute('escrever', { valor: 7 })
        expect(tool.apply).toHaveBeenCalledWith(ctx, { amount: 7 })
        expect(JSON.parse(result.content)).toEqual({ feito: 'Gravar 7', resultado: { gravado: 7 } })
    })

    it('erro de negócio volta com a mensagem; erro inesperado sai genérico', async () => {
        const business = { ...readTool, run: vi.fn().mockRejectedValue(new AppError('Categoria não encontrada', 404)) }
        const unexpected = { ...readTool, name: 'quebra', run: vi.fn().mockRejectedValue(new Error('select * falhou')) }
        const spy = vi.spyOn(console, 'error').mockImplementation(() => { })
        const execute = createExecutor([business, unexpected], ctx)

        const a = await execute('ler', {})
        expect(a).toEqual({ content: JSON.stringify({ erro: 'Categoria não encontrada' }), isError: true })

        const b = await execute('quebra', {})
        expect(JSON.parse(b.content).erro).toBe('Erro ao consultar os dados.')
        expect(b.content).not.toMatch(/select/)
        spy.mockRestore()
    })
})
