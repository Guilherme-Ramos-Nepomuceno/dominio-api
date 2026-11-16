import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { IPluggyRepository } from '../types/protocols/pluggy-repository.protocol'
import { IPluggyUseCase } from '../types/usecases/pluggy.usecase'
import { INotificationUseCase } from '../types/usecases/push.usecase'
import { webhookSecretMatches } from '../utils/pluggy-webhook'

export interface PluggyWebhookReceipt {
    statusCode: 202 | 200 | 401 | 404
    // Trabalho de fundo (sync + push). O controller não espera — a Pluggy
    // quer resposta em até 10s —, os testes esperam.
    processing?: Promise<void>
}

export interface IPluggyWebhookUseCase {
    receive(connectionId: string, secret: unknown, payload: unknown): Promise<PluggyWebhookReceipt>
}

// Eventos em que a conexão pode ter mudado de estado (caiu, pediu ação,
// voltou): consulta o item de novo e avisa se precisar reconectar.
const HEALTH_EVENTS = new Set(['item/error', 'item/waiting_user_action', 'item/waiting_user_input', 'item/login_succeeded'])

type WebhookBody = { event?: unknown; itemId?: unknown; transactionIds?: unknown }

// Recebe os avisos da aplicação Pluggy DA PESSOA (webhook com evento `all`,
// ver ADR-025 e ADR-026):
// - item/updated: o banco atualizou (no MeuPluggy, a cada ~24h) → sincroniza
//   e avisa por push se chegou algo pra revisar;
// - item/error e afins: a conexão mudou de estado → guarda e avisa se caiu;
// - item/deleted: o banco foi removido no MeuPluggy → marca como desconectado;
// - transactions/deleted|updated: o banco cancelou/corrigiu lançamentos →
//   tira ou corrige o que ainda está na revisão.
// O resto (transactions/created, connector/status_updated...) é ignorado.
@injectable()
export class PluggyWebhookService implements IPluggyWebhookUseCase {
    constructor(
        @inject(TOKENS.PluggyRepository) private pluggyRepository: IPluggyRepository,
        @inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase,
        @inject(TOKENS.NotificationService) private notificationService: INotificationUseCase,
    ) { }

    async receive(connectionId: string, secret: unknown, payload: unknown): Promise<PluggyWebhookReceipt> {
        // 404/401 não são reenviados pela Pluggy — certo pra quem não é nosso.
        const connection = await this.pluggyRepository.findConnectionById(connectionId)
        if (!connection) return { statusCode: 404 }
        if (!webhookSecretMatches(secret, connection.webhookSecretHash)) return { statusCode: 401 }

        const body = (payload && typeof payload === 'object' ? payload : {}) as WebhookBody
        const event = typeof body.event === 'string' ? body.event : ''
        const itemId = typeof body.itemId === 'string' ? body.itemId : null
        // Item que a pessoa não ligou no app (ou já removeu): nada a fazer.
        if (!itemId || !connection.items.some((item) => item.pluggyItemId === itemId)) return { statusCode: 200 }

        const work = this.workFor(event, connection.id, connection.userId, itemId, body)
        if (!work) return { statusCode: 200 }

        const processing = work().catch((error: any) => {
            console.error(`[pluggy.webhook] falha processando ${event}:`, error?.message ?? error)
        })
        return { statusCode: 202, processing }
    }

    private workFor(event: string, connectionId: string, userId: string, itemId: string, body: WebhookBody): (() => Promise<void>) | null {
        if (event === 'item/updated') return () => this.processUpdated(connectionId, userId)
        if (HEALTH_EVENTS.has(event)) {
            return async () => {
                await this.pluggyService.refreshItemHealth(userId, itemId)
                await this.notificationService.notifyBankHealth(userId, new Date())
            }
        }
        if (event === 'item/deleted') {
            return async () => {
                await this.pluggyService.markItemDeleted(userId, itemId)
                await this.notificationService.notifyBankHealth(userId, new Date())
            }
        }
        if (event === 'transactions/deleted' || event === 'transactions/updated') {
            const ids = Array.isArray(body.transactionIds) ? body.transactionIds.filter((id): id is string => typeof id === 'string') : []
            if (ids.length === 0) return null
            return event === 'transactions/deleted'
                ? async () => { await this.pluggyService.handleBankTransactionsDeleted(userId, itemId, ids) }
                : async () => { await this.pluggyService.handleBankTransactionsUpdated(userId, itemId, ids) }
        }
        return null
    }

    private async processUpdated(connectionId: string, userId: string): Promise<void> {
        const startedAt = new Date()
        const result = await this.pluggyService.sync(userId, { source: 'webhook' })
        if (!result.skipped && result.created > 0) {
            await this.pluggyRepository.markBankNotifyPending(connectionId, startedAt)
        }
        await this.notificationService.notifyBankTransactions(userId, new Date())
        // O sync acabou de conferir a saúde dos itens (inclusive autorização
        // perto de vencer).
        await this.notificationService.notifyBankHealth(userId, new Date())
    }
}
