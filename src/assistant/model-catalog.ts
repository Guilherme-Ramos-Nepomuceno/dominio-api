import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { PROVIDERS } from './providers'
import { translateAnthropicError } from './runners/anthropic.runner'
import { translateOpenAIError } from './runners/openai.runner'
import { AiProviderId, AssistantProviderError } from './types'

// Confere a chave e lista os modelos que ela alcança — uma chamada só, sem
// gastar tokens. A lista alimenta o seletor de modelo do app.

const MAX_MODELS = 300

// Modelos que não conversam (embeddings, imagem, áudio...).
const NON_CHAT = /(embed|whisper|tts|dall-e|image|imagen|audio|realtime|transcribe|moderation|search|aqa|veo|computer-use)/i

export interface ModelCatalogDeps {
    anthropic?: (apiKey: string) => Anthropic
    openai?: (apiKey: string, baseURL?: string) => OpenAI
    fetch?: typeof fetch
}

export async function listModels(provider: AiProviderId, apiKey: string, deps: ModelCatalogDeps = {}): Promise<string[]> {
    const info = PROVIDERS[provider]

    if (provider === 'ANTHROPIC') {
        const client = deps.anthropic?.(apiKey) ?? new Anthropic({ apiKey, maxRetries: 1 })
        try {
            const ids: string[] = []
            for await (const model of client.models.list({ limit: 100 })) ids.push(model.id)
            // Só a geração que o loop sabe usar, na ordem do catálogo.
            return info.allowedModels!.filter((id) => ids.includes(id))
        } catch (error) {
            throw translateAnthropicError(error) ?? error
        }
    }

    // OpenRouter: a lista de modelos é pública, então a chave é conferida à parte.
    if (provider === 'OPENROUTER') {
        const doFetch = deps.fetch ?? fetch
        let response: Response
        try {
            response = await doFetch(`${info.baseURL}/key`, { headers: { Authorization: `Bearer ${apiKey}` } })
        } catch {
            throw new AssistantProviderError('PROVIDER_ERROR', 'Não consegui falar com o OpenRouter agora. Tente de novo.')
        }
        if (response.status === 401 || response.status === 403) {
            throw new AssistantProviderError('INVALID_KEY', 'A chave do OpenRouter foi recusada. Confira se copiou a chave inteira.')
        }
        if (!response.ok) throw new AssistantProviderError('PROVIDER_ERROR', 'O OpenRouter está com instabilidade. Tente de novo em instantes.')
    }

    const client = deps.openai?.(apiKey, info.baseURL) ?? new OpenAI({ apiKey, baseURL: info.baseURL, maxRetries: 1 })
    try {
        const models: Array<{ id: string; supported_parameters?: string[] }> = []
        for await (const model of client.models.list()) {
            models.push(model as any)
            if (models.length >= 2000) break
        }
        return models
            // OpenRouter diz quais aceitam tools; sem tools o assistente não funciona.
            .filter((m) => !Array.isArray(m.supported_parameters) || m.supported_parameters.includes('tools'))
            .map((m) => m.id.replace(/^models\//, ''))
            .filter((id) => !NON_CHAT.test(id))
            .sort((a, b) => a.localeCompare(b))
            .slice(0, MAX_MODELS)
    } catch (error) {
        throw translateOpenAIError(error, info.label) ?? error
    }
}
