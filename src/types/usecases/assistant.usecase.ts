import { AiProviderId, AssistantStreamEvent, PendingActionView, TurnStop } from '../../assistant/types'

export interface AssistantProviderView {
    id: AiProviderId
    label: string
    keysUrl: string
    allowedModels: string[] | null
    defaultModel: string | null
}

export interface AssistantStatusDTO {
    // false = servidor sem AI_KEYS_ENCRYPTION_KEY (assistente desligado).
    enabled: boolean
    providers: AssistantProviderView[]
    connection: {
        provider: AiProviderId
        model: string
        keyHint: string
        dataConsentAt: string
        updatedAt: string
    } | null
}

export interface SaveConnectionDTO {
    provider: AiProviderId
    model: string
    // Ausente = mantém a chave salva (só troca o modelo).
    apiKey?: string
    consent: true
}

export interface TranscriptItem {
    id: string
    role: 'user' | 'assistant'
    text: string
    // Rótulos das consultas feitas na resposta ("Somando os gastos por categoria").
    tools?: string[]
    actionIds?: string[]
    stop?: TurnStop
    at: string
}

export interface ConversationListItem {
    id: string
    title: string | null
    provider: AiProviderId
    model: string
    updatedAt: string
}

export interface ConversationDTO extends ConversationListItem {
    transcript: TranscriptItem[]
    actions: PendingActionView[]
    // Conversa com outro provedor que o configurado agora: só leitura.
    canContinue: boolean
}

export interface ChatSession {
    conversationId: string
    run(emit: (event: AssistantStreamEvent) => void, signal: AbortSignal): Promise<void>
}

export interface IAssistantUseCase {
    getStatus(baseUserId: string): Promise<AssistantStatusDTO>
    listModels(baseUserId: string, provider: AiProviderId, apiKey?: string): Promise<string[]>
    saveConnection(baseUserId: string, data: SaveConnectionDTO): Promise<AssistantStatusDTO>
    deleteConnection(baseUserId: string): Promise<void>

    listConversations(baseUserId: string, accountId: string): Promise<ConversationListItem[]>
    getConversation(baseUserId: string, accountId: string, id: string): Promise<ConversationDTO>
    deleteConversation(baseUserId: string, accountId: string, id: string): Promise<void>

    // Confere tudo antes de abrir o stream (erros aqui viram HTTP normal).
    prepareChat(baseUserId: string, accountId: string, data: { conversationId?: string; message: string }): Promise<ChatSession>

    confirmAction(baseUserId: string, accountId: string, actionId: string): Promise<PendingActionView>
    rejectAction(baseUserId: string, accountId: string, actionId: string): Promise<PendingActionView>
}
