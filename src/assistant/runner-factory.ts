import { PROVIDERS } from './providers'
import { AnthropicRunner } from './runners/anthropic.runner'
import { OpenAICompatibleRunner } from './runners/openai.runner'
import { AiProviderId, TurnRunner } from './types'

export type RunnerFactory = (provider: AiProviderId) => TurnRunner

export const defaultRunnerFactory: RunnerFactory = (provider) => {
    if (provider === 'ANTHROPIC') return new AnthropicRunner()
    const info = PROVIDERS[provider]
    return new OpenAICompatibleRunner({ baseURL: info.baseURL, providerLabel: info.label })
}
