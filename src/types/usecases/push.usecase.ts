export interface PushPayload {
    title: string
    body: string
    url: string
}

export type PushSendResult = 'ok' | 'gone' | 'error'

// Envio de fato (web-push) atrás de uma interface — os testes trocam por um
// falso e o resto do código não sabe se as chaves VAPID existem.
export interface IPushSender {
    isConfigured(): boolean
    publicKey(): string | null
    send(subscription: { endpoint: string; p256dh: string; auth: string }, payload: PushPayload): Promise<PushSendResult>
}

export interface SubscribePushDTO {
    endpoint: string
    keys: { p256dh: string; auth: string }
}

export interface IPushUseCase {
    getPublicKey(): { publicKey: string | null }
    subscribe(userId: string, data: SubscribePushDTO, userAgent?: string | null): Promise<void>
    unsubscribe(userId: string, endpoint: string): Promise<void>
    // Quantos dispositivos receberam. Inscrições 404/410 são removidas.
    sendToUser(userId: string, payload: PushPayload, now?: Date): Promise<number>
}

export interface NotificationRunResult {
    configured: boolean
    quietHours: boolean
    usersEvaluated: number
    sent: number
}

export interface INotificationUseCase {
    run(now?: Date): Promise<NotificationRunResult>
    // Push "lançamentos novos do banco para revisar" — chamado logo depois
    // do sync do webhook e de novo a cada rodada do job (pra quem chegou fora
    // do horário). true se enviou.
    notifyBankTransactions(userId: string, now?: Date): Promise<boolean>
    // Push "a conexão com o banco parou" / "a autorização vence em N dias" —
    // chamado pelos webhooks de erro e a cada rodada do job. Quantos enviou.
    notifyBankHealth(userId: string, now?: Date): Promise<number>
}
