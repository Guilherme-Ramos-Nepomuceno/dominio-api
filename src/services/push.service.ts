import { injectable, inject } from 'tsyringe'
import webpush from 'web-push'
import { TOKENS } from '../containers/constants'
import { env } from '../config/env'
import { AppError } from '../errors/AppError'
import { IPushRepository } from '../types/protocols/push-repository.protocol'
import { IPushSender, IPushUseCase, PushPayload, PushSendResult, SubscribePushDTO } from '../types/usecases/push.usecase'

// Sender real: web-push com as chaves VAPID do ambiente. Sem as três chaves,
// fica "desligado" — nunca lança, só não envia nada.
@injectable()
export class WebPushSender implements IPushSender {
    private readonly configured: boolean

    constructor() {
        this.configured = !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT)
        if (this.configured) {
            webpush.setVapidDetails(env.VAPID_SUBJECT!, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!)
        }
    }

    isConfigured(): boolean {
        return this.configured
    }

    publicKey(): string | null {
        return this.configured ? env.VAPID_PUBLIC_KEY! : null
    }

    async send(subscription: { endpoint: string; p256dh: string; auth: string }, payload: PushPayload): Promise<PushSendResult> {
        if (!this.configured) return 'error'
        try {
            await webpush.sendNotification(
                { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
                JSON.stringify(payload),
                { TTL: 60 * 60 * 12 },
            )
            return 'ok'
        } catch (error: any) {
            // 404/410 = inscrição expirada ou cancelada no navegador.
            if (error?.statusCode === 404 || error?.statusCode === 410) return 'gone'
            console.error('[push] falha ao enviar notificação:', error?.statusCode ?? '', error?.message ?? error)
            return 'error'
        }
    }
}

@injectable()
export class PushService implements IPushUseCase {
    constructor(
        @inject(TOKENS.PushRepository) private pushRepository: IPushRepository,
        @inject(TOKENS.PushSender) private sender: IPushSender,
    ) { }

    getPublicKey(): { publicKey: string | null } {
        return { publicKey: this.sender.publicKey() }
    }

    async subscribe(userId: string, data: SubscribePushDTO, userAgent?: string | null): Promise<void> {
        if (!this.sender.isConfigured()) throw new AppError('Notificações push não estão configuradas no servidor', 503)
        await this.pushRepository.upsertSubscription({
            userId,
            endpoint: data.endpoint,
            p256dh: data.keys.p256dh,
            auth: data.keys.auth,
            userAgent: userAgent ? userAgent.slice(0, 300) : null,
        })
    }

    async unsubscribe(userId: string, endpoint: string): Promise<void> {
        await this.pushRepository.deleteSubscription(userId, endpoint)
    }

    async sendToUser(userId: string, payload: PushPayload, now: Date = new Date()): Promise<number> {
        if (!this.sender.isConfigured()) return 0
        const subscriptions = await this.pushRepository.findSubscriptionsByUserId(userId)
        let delivered = 0
        for (const subscription of subscriptions) {
            const result = await this.sender.send(subscription, payload)
            if (result === 'ok') {
                delivered++
                await this.pushRepository.touchSubscription(subscription.id, now)
            } else if (result === 'gone') {
                await this.pushRepository.deleteSubscriptionById(subscription.id)
            }
        }
        return delivered
    }
}
