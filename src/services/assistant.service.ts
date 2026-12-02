import { randomUUID } from 'crypto'
import { inject, injectable } from 'tsyringe'
import { AiConnection, AssistantAction, AssistantConversation, Prisma } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { decryptWithKey, encryptWithKey, getAiKeysEncryptionKey } from '../config/crypto'
import { IAssistantRepository } from '../types/protocols/assistant-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import {
    AssistantStatusDTO,
    ChatSession,
    ConversationDTO,
    ConversationListItem,
    IAssistantUseCase,
    SaveConnectionDTO,
    TranscriptItem,
} from '../types/usecases/assistant.usecase'
import { AssistantToolbox } from '../assistant/toolbox'
import { PROVIDERS, PROVIDER_IDS, isModelAllowed, keyHint } from '../assistant/providers'
import { buildSystemPrompt, turnPreamble } from '../assistant/system-prompt'
import { TITLE_SYSTEM, cleanTitle, fallbackTitle, shouldRetitle, titlePrompt } from '../assistant/conversation-title'
import { createExecutor, toToolSpec } from '../assistant/tool-schema'
import { RunnerFactory } from '../assistant/runner-factory'
import { listModels as defaultListModels } from '../assistant/model-catalog'
import {
    AiProviderId,
    AssistantProviderError,
    AssistantStreamEvent,
    PendingActionView,
    RunTurnResult,
} from '../assistant/types'
import { todayInSaoPaulo } from '../utils/plan-period'

export type ListModelsFn = (provider: AiProviderId, apiKey: string) => Promise<string[]>

// Quantas rodadas de tools numa resposta antes de parar (protege a chave da pessoa).
export const MAX_TOOL_ROUNDS = 8
// Histórico grande demais fica caro em toda mensagem: pede uma conversa nova.
export const MAX_HISTORY_CHARS = 400_000
export const MAX_MESSAGE_CHARS = 4_000
// Proposta velha não vale mais (os dados podem ter mudado).
export const ACTION_TTL_MS = 24 * 60 * 60 * 1000

// Conversas com uma resposta em andamento (o processo é um só; a trava
// otimista no banco cobre o resto).
const running = new Set<string>()

function providerErrorToApp(error: AssistantProviderError): AppError {
    const status = error.code === 'INVALID_KEY' ? 400 : error.code === 'PROVIDER_RATE_LIMIT' ? 429 : 502
    return new AppError(error.message, status)
}

function actionView(action: AssistantAction): PendingActionView {
    return { id: action.id, toolName: action.toolName, summary: action.summary, status: action.status, error: action.error }
}

@injectable()
export class AssistantService implements IAssistantUseCase {
    constructor(
        @inject(TOKENS.AssistantRepository) private repository: IAssistantRepository,
        @inject(TOKENS.UserRepository) private userRepository: Pick<IUserRepository, 'findById'>,
        @inject(TOKENS.AssistantToolbox) private toolbox: AssistantToolbox,
        @inject(TOKENS.AssistantRunnerFactory) private runnerFor: RunnerFactory,
        @inject(TOKENS.AssistantListModels) private listModelsFn: ListModelsFn = defaultListModels,
    ) { }

    // --- Conexão (chave de API) ---

    async getStatus(baseUserId: string): Promise<AssistantStatusDTO> {
        const connection = getAiKeysEncryptionKey() ? await this.repository.findConnection(baseUserId) : null
        return {
            enabled: getAiKeysEncryptionKey() !== null,
            providers: PROVIDER_IDS.map((id) => {
                const info = PROVIDERS[id]
                return { id, label: info.label, keysUrl: info.keysUrl, allowedModels: info.allowedModels, defaultModel: info.defaultModel }
            }),
            connection: connection
                ? {
                    provider: connection.provider,
                    model: connection.model,
                    keyHint: connection.keyHint,
                    dataConsentAt: connection.dataConsentAt.toISOString(),
                    updatedAt: connection.updatedAt.toISOString(),
                }
                : null,
        }
    }

    async listModels(baseUserId: string, provider: AiProviderId, apiKey?: string): Promise<string[]> {
        const key = apiKey?.trim() || (await this.storedKeyFor(baseUserId, provider))
        try {
            return await this.listModelsFn(provider, key)
        } catch (error) {
            if (error instanceof AssistantProviderError) throw providerErrorToApp(error)
            throw error
        }
    }

    async saveConnection(baseUserId: string, data: SaveConnectionDTO): Promise<AssistantStatusDTO> {
        const encryptionKey = this.requireEncryptionKey()
        const model = data.model.trim()
        if (!isModelAllowed(data.provider, model)) throw new AppError('Esse modelo não é aceito pelo assistente', 400)

        const newKey = data.apiKey?.trim()
        // A lista de modelos também confere a chave (uma chamada, sem gastar tokens).
        const models = await this.listModels(baseUserId, data.provider, newKey)
        if (models.length > 0 && !models.includes(model)) throw new AppError('Esse modelo não aparece para a sua chave. Escolha outro da lista.', 400)

        if (newKey) {
            await this.repository.upsertConnection(baseUserId, {
                provider: data.provider,
                model,
                apiKeyCiphertext: encryptWithKey(encryptionKey, newKey),
                keyHint: keyHint(newKey),
                dataConsentAt: new Date(),
            })
        } else {
            await this.repository.updateConnectionModel(baseUserId, model)
        }
        return this.getStatus(baseUserId)
    }

    async deleteConnection(baseUserId: string): Promise<void> {
        await this.repository.deleteConnection(baseUserId)
    }

    // --- Conversas ---

    async listConversations(baseUserId: string, accountId: string): Promise<ConversationListItem[]> {
        const list = await this.repository.listConversations(baseUserId, accountId, 50)
        return list.map((c) => ({ id: c.id, title: c.title, provider: c.provider, model: c.model, updatedAt: c.updatedAt.toISOString() }))
    }

    async getConversation(baseUserId: string, accountId: string, id: string): Promise<ConversationDTO> {
        const conversation = await this.ownedConversation(baseUserId, accountId, id)
        const [actions, connection] = await Promise.all([this.repository.listActions(id), this.repository.findConnection(baseUserId)])
        return {
            id: conversation.id,
            title: conversation.title,
            provider: conversation.provider,
            model: conversation.model,
            updatedAt: conversation.updatedAt.toISOString(),
            transcript: conversation.transcript as unknown as TranscriptItem[],
            actions: actions.map(actionView),
            canContinue: connection?.provider === conversation.provider,
        }
    }

    async deleteConversation(baseUserId: string, accountId: string, id: string): Promise<void> {
        await this.ownedConversation(baseUserId, accountId, id)
        if (running.has(id)) throw new AppError('Espere a resposta terminar para apagar a conversa', 409)
        await this.repository.deleteConversation(id)
    }

    // --- Chat ---

    async prepareChat(baseUserId: string, accountId: string, data: { conversationId?: string; message: string }): Promise<ChatSession> {
        const encryptionKey = this.requireEncryptionKey()
        const message = data.message.trim()
        if (!message) throw new AppError('Escreva uma mensagem', 400)
        if (message.length > MAX_MESSAGE_CHARS) throw new AppError(`Mensagem longa demais (máximo ${MAX_MESSAGE_CHARS} caracteres)`, 400)

        const connection = await this.repository.findConnection(baseUserId)
        if (!connection) throw new AppError('Configure o assistente com a chave da sua IA antes de conversar', 409)

        let conversation: AssistantConversation
        if (data.conversationId) {
            conversation = await this.ownedConversation(baseUserId, accountId, data.conversationId)
            if (conversation.provider !== connection.provider) {
                throw new AppError('Essa conversa foi com outro provedor de IA. Comece uma conversa nova.', 409)
            }
            if (JSON.stringify(conversation.messages).length > MAX_HISTORY_CHARS) {
                throw new AppError('Essa conversa ficou longa demais. Comece uma conversa nova para continuar.', 409)
            }
        } else {
            conversation = await this.repository.createConversation({
                ownerId: baseUserId,
                accountId,
                provider: connection.provider,
                // Modelo e system prompt ficam presos à conversa (histórico só cresce).
                model: connection.model,
                systemPrompt: await this.systemPromptFor(baseUserId, accountId),
            })
        }

        if (running.has(conversation.id)) throw new AppError('Ainda estou respondendo a mensagem anterior', 409)
        running.add(conversation.id)

        const apiKey = decryptWithKey(encryptionKey, connection.apiKeyCiphertext)
        return {
            conversationId: conversation.id,
            run: (emit, signal) => this.runChat(conversation, connection, apiKey, baseUserId, message, emit, signal),
        }
    }

    private async runChat(
        conversation: AssistantConversation,
        connection: AiConnection,
        apiKey: string,
        baseUserId: string,
        message: string,
        emit: (event: AssistantStreamEvent) => void,
        signal: AbortSignal,
    ): Promise<void> {
        // Conversa a resumir no título depois da resposta (fora da trava).
        let retitleFrom: TranscriptItem[] | null = null
        try {
            emit({ type: 'conversation', id: conversation.id, title: conversation.title })

            const turnStartedAt = new Date()
            const ctx = await this.toolbox.context(conversation.accountId, baseUserId, turnStartedAt)
            const transcript = conversation.transcript as unknown as TranscriptItem[]
            // Ações resolvidas desde o início do turno anterior (inclui as
            // confirmadas enquanto aquela resposta ainda chegava).
            const lastUser = [...transcript].reverse().find((item) => item.role === 'user')
            const resolved = lastUser ? await this.repository.listResolvedSince(conversation.id, new Date(lastUser.at)) : []
            const userText = `${turnPreamble({
                today: todayInSaoPaulo(ctx.now),
                currentPeriod: ctx.currentPeriod,
                monthStartDay: ctx.monthStartDay,
                resolvedActions: resolved.map((a) => ({ summary: a.summary, status: a.status })),
            })}\n\n${message}`

            const tools = this.toolbox.all()
            const toolLabels: string[] = []
            const actionIds: string[] = []
            const execute = createExecutor(tools, ctx, {
                onStart: (tool) => {
                    if (!toolLabels.includes(tool.label)) toolLabels.push(tool.label)
                    emit({ type: 'tool', name: tool.name, label: tool.label, status: 'start' })
                },
                onEnd: (tool, ok) => emit({ type: 'tool', name: tool.name, label: tool.label, status: ok ? 'done' : 'error' }),
                propose: async (toolName, payload, summary) => {
                    const action = await this.repository.createAction({
                        conversationId: conversation.id,
                        toolName,
                        input: payload as Prisma.InputJsonValue,
                        summary,
                    })
                    actionIds.push(action.id)
                    const view = actionView(action)
                    emit({ type: 'action', action: view })
                    return view
                },
            })

            let result: RunTurnResult
            try {
                result = await this.runnerFor(conversation.provider).runTurn({
                    apiKey,
                    model: conversation.model,
                    systemPrompt: conversation.systemPrompt,
                    history: conversation.messages as unknown[],
                    userText,
                    tools: tools.map((tool) => toToolSpec(tool, { stripAdditionalProperties: conversation.provider === 'GOOGLE' })),
                    execute,
                    emit,
                    signal,
                    maxRounds: MAX_TOOL_ROUNDS,
                })
            } catch (error) {
                if (error instanceof AssistantProviderError) {
                    emit({ type: 'error', code: error.code, message: error.message })
                } else {
                    console.error('[assistant] falha na resposta', error)
                    emit({ type: 'error', code: 'INTERNAL', message: 'Algo deu errado na resposta. Tente de novo.' })
                }
                // Conversa nova que nem começou não fica vazia na lista.
                if (transcript.length === 0) await this.repository.deleteConversation(conversation.id)
                return
            }

            const now = new Date().toISOString()
            const nextTranscript: TranscriptItem[] = [
                ...transcript,
                { id: randomUUID(), role: 'user', text: message, at: turnStartedAt.toISOString() },
                {
                    id: randomUUID(),
                    role: 'assistant',
                    text: result.text,
                    ...(toolLabels.length ? { tools: toolLabels } : {}),
                    ...(actionIds.length ? { actionIds } : {}),
                    stop: result.stop,
                    at: now,
                },
            ]
            const saved = await this.repository.saveConversationTurn(conversation.id, conversation.version, {
                messages: result.messages as Prisma.InputJsonValue,
                transcript: nextTranscript as unknown as Prisma.InputJsonValue,
                ...(conversation.title ? {} : { title: fallbackTitle(message) }),
            })
            if (!saved) {
                emit({ type: 'error', code: 'CONVERSATION_BUSY', message: 'Outra mensagem foi enviada ao mesmo tempo. Abra a conversa de novo.' })
                return
            }
            emit({ type: 'done', stop: result.stop })
            if (shouldRetitle(nextTranscript.filter((item) => item.role === 'user').length)) retitleFrom = nextTranscript
        } catch (error) {
            console.error('[assistant] falha ao conversar', error)
            emit({ type: 'error', code: 'INTERNAL', message: 'Algo deu errado. Tente de novo.' })
        } finally {
            running.delete(conversation.id)
        }

        // Depois do "done" o app já libera o campo; o stream só fecha quando o
        // título fica pronto, e aí o app recarrega a lista de conversas.
        if (retitleFrom) await this.retitle(conversation, apiKey, retitleFrom)
    }

    // Resume o assunto da conversa num título curto com a IA da pessoa. Falhou
    // ou veio vazio: fica o título que já estava.
    private async retitle(conversation: AssistantConversation, apiKey: string, transcript: TranscriptItem[]): Promise<void> {
        const runner = this.runnerFor(conversation.provider)
        if (!runner.complete) return
        try {
            const raw = await runner.complete({
                apiKey,
                model: conversation.model,
                system: TITLE_SYSTEM,
                prompt: titlePrompt(transcript.map((item) => ({ role: item.role, text: item.text }))),
            })
            const title = cleanTitle(raw)
            if (title) await this.repository.updateConversationTitle(conversation.id, title)
        } catch (error) {
            console.warn('[assistant] não consegui gerar o título da conversa', error instanceof Error ? error.message : error)
        }
    }

    // --- Ações (propostas de mudança) ---

    async confirmAction(baseUserId: string, accountId: string, actionId: string): Promise<PendingActionView> {
        const action = await this.ownedAction(baseUserId, accountId, actionId)
        if (action.status !== 'PENDING') return actionView(action)
        if (Date.now() - action.createdAt.getTime() > ACTION_TTL_MS) {
            await this.repository.claimAction(actionId, 'REJECTED')
            throw new AppError('Essa proposta expirou. Peça de novo ao assistente.', 410)
        }

        const tool = this.toolbox.find(action.toolName)
        if (!tool || tool.kind !== 'write') throw new AppError('Ação desconhecida', 400)

        // Só um "Confirmar" passa (dois cliques não aplicam duas vezes).
        if (!(await this.repository.claimAction(actionId, 'CONFIRMED'))) {
            const current = await this.repository.findAction(actionId)
            return actionView(current!)
        }

        try {
            const ctx = await this.toolbox.context(action.conversation.accountId, baseUserId)
            const result = await tool.apply(ctx, action.input)
            return actionView(await this.repository.finishAction(actionId, { status: 'CONFIRMED', result: (result ?? null) as Prisma.InputJsonValue }))
        } catch (error: any) {
            const message = typeof error?.statusCode === 'number' ? error.message : 'Não foi possível aplicar a mudança.'
            if (typeof error?.statusCode !== 'number') console.error('[assistant] ação falhou', action.toolName, error)
            return actionView(await this.repository.finishAction(actionId, { status: 'FAILED', error: message }))
        }
    }

    async rejectAction(baseUserId: string, accountId: string, actionId: string): Promise<PendingActionView> {
        await this.ownedAction(baseUserId, accountId, actionId)
        await this.repository.claimAction(actionId, 'REJECTED')
        return actionView((await this.repository.findAction(actionId))!)
    }

    // --- Apoio ---

    private requireEncryptionKey(): Buffer {
        const key = getAiKeysEncryptionKey()
        if (!key) throw new AppError('O assistente não está disponível neste servidor', 503)
        return key
    }

    private async storedKeyFor(baseUserId: string, provider: AiProviderId): Promise<string> {
        const encryptionKey = this.requireEncryptionKey()
        const connection = await this.repository.findConnection(baseUserId)
        if (!connection || connection.provider !== provider) throw new AppError('Cole a chave de API do provedor escolhido', 400)
        return decryptWithKey(encryptionKey, connection.apiKeyCiphertext)
    }

    // Conversa é de quem fez login E da conta ativa (a do casal tem as suas).
    private async ownedConversation(baseUserId: string, accountId: string, id: string): Promise<AssistantConversation> {
        const conversation = await this.repository.findConversation(id)
        if (!conversation || conversation.ownerId !== baseUserId || conversation.accountId !== accountId) {
            throw new AppError('Conversa não encontrada', 404)
        }
        return conversation
    }

    private async ownedAction(baseUserId: string, accountId: string, actionId: string) {
        const action = await this.repository.findAction(actionId)
        if (!action || action.conversation.ownerId !== baseUserId || action.conversation.accountId !== accountId) {
            throw new AppError('Proposta não encontrada', 404)
        }
        return action
    }

    private async systemPromptFor(baseUserId: string, accountId: string): Promise<string> {
        const [person, account] = await Promise.all([
            this.userRepository.findById(baseUserId),
            accountId === baseUserId ? null : this.userRepository.findById(accountId),
        ])
        const ctx = await this.toolbox.context(accountId, baseUserId)
        return buildSystemPrompt({
            personName: person?.name?.split(' ')[0] ?? null,
            isCoupleAccount: (account ?? person)?.accountType === 'COUPLE',
            monthStartDay: ctx.monthStartDay,
        })
    }
}
