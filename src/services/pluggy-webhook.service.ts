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

// Recebe o `item/updated` que a Pluggy manda (da aplicação Pluggy DA PESSOA)
// quando um banco atualizou — no MeuPluggy, a cada ~24h. Sincroniza na hora e
// avisa por push se chegou algo pra revisar. Ver ADR-025.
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

        const body = (payload && typeof payload === 'object' ? payload : {}) as { event?: unknown; itemId?: unknown }
        if (body.event !== 'item/updated' || typeof body.itemId !== 'string') return { statusCode: 200 }
        // Item que a pessoa não ligou no app (ou já removeu): nada a sincronizar.
        if (!connection.items.some((item) => item.pluggyItemId === body.itemId)) return { statusCode: 200 }

        const processing = this.process(connection.id, connection.userId).catch((error: any) => {
            console.error('[pluggy.webhook] falha processando aviso:', error?.message ?? error)
        })
        return { statusCode: 202, processing }
    }

    private async process(connectionId: string, userId: string): Promise<void> {
        const startedAt = new Date()
        const result = await this.pluggyService.sync(userId, { source: 'webhook' })
        if (!result.skipped && result.created > 0) {
            await this.pluggyRepository.markBankNotifyPending(connectionId, startedAt)
        }
        await this.notificationService.notifyBankTransactions(userId, new Date())
    }
}
