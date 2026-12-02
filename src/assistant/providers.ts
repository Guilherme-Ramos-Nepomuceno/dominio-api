import { AiProviderId } from './types'

// Catálogo dos provedores aceitos. Claude usa o SDK oficial da Anthropic; os
// demais falam a API de chat da OpenAI (OpenAI, OpenRouter e o endpoint
// compatível do Gemini), com o SDK `openai` e outro `baseURL`.
//
// Fora do Claude não fixamos nomes de modelo: eles mudam rápido. O app lista
// os modelos do próprio provedor com a chave da pessoa (POST /assistant/models).

export interface ProviderInfo {
    id: AiProviderId
    label: string
    // Onde a pessoa cria a chave (mostrado no app).
    keysUrl: string
    // Claude: só a geração atual, porque os parâmetros do loop (raciocínio
    // adaptativo, effort) dependem dela. null = qualquer modelo do provedor.
    allowedModels: string[] | null
    defaultModel: string | null
    baseURL?: string
}

export const PROVIDERS: Record<AiProviderId, ProviderInfo> = {
    ANTHROPIC: {
        id: 'ANTHROPIC',
        label: 'Claude (Anthropic)',
        keysUrl: 'https://console.anthropic.com/settings/keys',
        allowedModels: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
        defaultModel: 'claude-opus-5-5',
    },
    OPENAI: {
        id: 'OPENAI',
        label: 'ChatGPT (OpenAI)',
        keysUrl: 'https://platform.openai.com/api-keys',
        allowedModels: null,
        defaultModel: null,
    },
    OPENROUTER: {
        id: 'OPENROUTER',
        label: 'OpenRouter (vários modelos)',
        keysUrl: 'https://openrouter.ai/settings/keys',
        allowedModels: null,
        defaultModel: null,
        baseURL: 'https://openrouter.ai/api/v1',
    },
    GOOGLE: {
        id: 'GOOGLE',
        label: 'Gemini (Google)',
        keysUrl: 'https://aistudio.google.com/apikey',
        allowedModels: null,
        defaultModel: null,
        baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    },
}

export const PROVIDER_IDS = Object.keys(PROVIDERS) as AiProviderId[]

export function isModelAllowed(provider: AiProviderId, model: string): boolean {
    const allowed = PROVIDERS[provider].allowedModels
    return allowed ? allowed.includes(model) : model.trim().length > 0
}

// Só os 4 últimos caracteres voltam para o app ("…a1b2").
export function keyHint(apiKey: string): string {
    return apiKey.slice(-4)
}
