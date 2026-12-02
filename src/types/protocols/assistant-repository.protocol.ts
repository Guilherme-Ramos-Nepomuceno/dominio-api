import { AiConnection, AiProvider, AssistantAction, AssistantActionStatus, AssistantConversation, Prisma } from '@prisma/client'

export interface SaveAiConnectionData {
    provider: AiProvider
    model: string
    apiKeyCiphertext: string
    keyHint: string
    dataConsentAt: Date
}

export interface CreateConversationData {
    ownerId: string
    accountId: string
    provider: AiProvider
    model: string
    systemPrompt: string
}

export type ConversationSummary = Pick<AssistantConversation, 'id' | 'title' | 'provider' | 'model' | 'createdAt' | 'updatedAt'>

export interface IAssistantRepository {
    findConnection(userId: string): Promise<AiConnection | null>
    upsertConnection(userId: string, data: SaveAiConnectionData): Promise<AiConnection>
    // Troca só o modelo (mesma chave e provedor).
    updateConnectionModel(userId: string, model: string): Promise<AiConnection>
    deleteConnection(userId: string): Promise<void>

    createConversation(data: CreateConversationData): Promise<AssistantConversation>
    findConversation(id: string): Promise<AssistantConversation | null>
    listConversations(ownerId: string, accountId: string, limit: number): Promise<ConversationSummary[]>
    // Grava só se ninguém gravou antes (version igual). false = outra mensagem ganhou.
    saveConversationTurn(
        id: string,
        expectedVersion: number,
        data: { messages: Prisma.InputJsonValue; transcript: Prisma.InputJsonValue; title?: string },
    ): Promise<boolean>
    updateConversationTitle(id: string, title: string): Promise<void>
    deleteConversation(id: string): Promise<void>

    createAction(data: { conversationId: string; toolName: string; input: Prisma.InputJsonValue; summary: string }): Promise<AssistantAction>
    findAction(id: string): Promise<(AssistantAction & { conversation: AssistantConversation }) | null>
    // Sai de PENDING uma vez só (dois cliques em "Confirmar" não aplicam duas vezes).
    claimAction(id: string, status: AssistantActionStatus): Promise<boolean>
    finishAction(id: string, data: { status: AssistantActionStatus; result?: Prisma.InputJsonValue; error?: string }): Promise<AssistantAction>
    listActions(conversationId: string): Promise<AssistantAction[]>
    // Ações resolvidas depois de `since` que o modelo ainda não ficou sabendo.
    listResolvedSince(conversationId: string, since: Date): Promise<AssistantAction[]>
}
