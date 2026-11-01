import { injectable, inject } from 'tsyringe'
import { timingSafeEqual } from 'crypto'
import { TOKENS } from '../containers/constants'
import { env } from '../config/env'
import { Controller, HttpRequest, HttpResponse, ok, noContent, unauthorized, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { INotificationUseCase, IPushUseCase } from '../types/usecases/push.usecase'
import { subscribePushSchema, unsubscribePushSchema } from '../validators/push.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

@injectable()
export class GetPushPublicKeyController implements Controller {
    constructor(@inject(TOKENS.PushService) private pushService: IPushUseCase) { }

    async handle(_request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(this.pushService.getPublicKey())
        } catch (error: any) {
            return handleError(error)
        }
    }
}

// Inscrição é sempre da pessoa que fez login (baseUserId), mesmo operando na
// conta do casal — o aviso é pessoal.
@injectable()
export class SubscribePushController implements Controller {
    constructor(@inject(TOKENS.PushService) private pushService: IPushUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = subscribePushSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            const userAgent = request.headers?.['user-agent'] ?? null
            await this.pushService.subscribe(request.baseUserId ?? request.userId!, parsed.data, userAgent)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UnsubscribePushController implements Controller {
    constructor(@inject(TOKENS.PushService) private pushService: IPushUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = unsubscribePushSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await this.pushService.unsubscribe(request.baseUserId ?? request.userId!, parsed.data.endpoint)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

function safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a)
    const bufB = Buffer.from(b)
    return bufA.length === bufB.length && timingSafeEqual(bufA, bufB)
}

// Rota interna do cron (sem login): protegida pelo header x-cron-secret.
@injectable()
export class RunNotificationsController implements Controller {
    constructor(@inject(TOKENS.NotificationService) private notificationService: INotificationUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const cronSecret = env.CRON_SECRET
            if (!cronSecret) return { statusCode: 503, body: { message: 'CRON_SECRET não configurado' } }
            const provided = request.headers?.['x-cron-secret']
            if (typeof provided !== 'string' || !safeEqual(provided, cronSecret)) return unauthorized('Segredo do cron inválido')

            return ok(await this.notificationService.run())
        } catch (error: any) {
            return handleError(error)
        }
    }
}
