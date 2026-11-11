import { PushSubscription } from '@prisma/client'

export interface IPushRepository {
    // Upsert por endpoint: o mesmo navegador reinscrito (ou trocando de
    // pessoa logada) atualiza a linha existente em vez de duplicar.
    upsertSubscription(data: { userId: string; endpoint: string; p256dh: string; auth: string; userAgent?: string | null }): Promise<PushSubscription>
    deleteSubscription(userId: string, endpoint: string): Promise<number>
    deleteSubscriptionById(id: string): Promise<void>
    findSubscriptionsByUserId(userId: string): Promise<PushSubscription[]>
    findUserIdsWithSubscriptions(): Promise<string[]>
    touchSubscription(id: string, at: Date): Promise<void>

    countLogsSince(userId: string, since: Date, excludeKinds?: string[]): Promise<number>
    // Registra o envio; false se esse aviso já foi registrado (idempotência).
    tryCreateLog(userId: string, kind: string, periodKey: string, at: Date): Promise<boolean>
    deleteLog(userId: string, kind: string, periodKey: string): Promise<void>
}
