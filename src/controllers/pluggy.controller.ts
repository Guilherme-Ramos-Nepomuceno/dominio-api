import { injectable, inject } from 'tsyringe'
import { IPluggyUseCase } from '../types/usecases/pluggy.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, noContent, serverError } from '../presentation/protocols'
import { AppError } from '../errors/AppError'
import { ValidationException } from '../types/validation-exception'
import { IPluggyWebhookUseCase } from '../services/pluggy-webhook.service'
import { PLUGGY_WEBHOOK_SECRET_HEADER } from '../utils/pluggy-webhook'
import { saveCredentialsSchema, addItemSchema, updateItemSchema, mapAccountSchema, updatePendingSchema, confirmPendingSchema, connectTokenSchema, linkInvestmentSchema } from '../validators/pluggy.validator'
import { IPluggyInvestmentUseCase } from '../types/usecases/pluggy-investment.usecase'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

@injectable()
export class GetPluggyConnectionController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.pluggyService.getConnectionStatus(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class SaveCredentialsController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = saveCredentialsSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.pluggyService.saveCredentials(request.userId!, parsed.data.clientId, parsed.data.clientSecret)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class AddPluggyItemController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = addItemSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.pluggyService.addItem(request.userId!, parsed.data.pluggyItemId, parsed.data.syncFromDate)
            return ok(result)
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdatePluggyItemController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const itemId = request.params?.itemId
            if (!itemId) throw new AppError('itemId não informado', 400)

            const parsed = updateItemSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.pluggyService.updateItemSyncFromDate(
                request.userId!,
                itemId,
                parsed.data.syncFromDate ?? null,
                parsed.data.discardExistingBefore,
            )
            return ok(result)
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ListPluggyAccountsController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const itemId = request.params?.itemId
            if (!itemId) throw new AppError('itemId não informado', 400)

            const result = await this.pluggyService.listAccounts(request.userId!, itemId)
            return ok(result)
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class MapPluggyAccountController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const itemId = request.params?.itemId
            if (!itemId) throw new AppError('itemId não informado', 400)

            const parsed = mapAccountSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.pluggyService.mapAccount(request.userId!, itemId, parsed.data.pluggyAccountId, parsed.data.cardId, parsed.data.paymentMethod)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class SyncPluggyController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            // A conexão Pluggy é da pessoa que fez login — mesmo operando na
            // conta do casal (header x-account-id), sincroniza as conexões dela.
            const auto = request.query?.auto === 'true'
            return ok(await this.pluggyService.sync(request.baseUserId ?? request.userId!, { auto }))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ListPluggyPendingController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.pluggyService.listPending(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdatePluggyPendingController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const id = request.params?.id
            if (!id) throw new AppError('id não informado', 400)

            const parsed = updatePendingSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.pluggyService.updatePending(request.userId!, id, parsed.data)
            return ok(result)
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ConfirmPluggyPendingController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = confirmPendingSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.pluggyService.confirmPending(request.userId!, parsed.data.ids)
            return ok(result)
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class CreatePluggyConnectTokenController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = connectTokenSchema.safeParse(request.body ?? undefined)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            return ok(await this.pluggyService.createConnectToken(request.baseUserId ?? request.userId!, parsed.data?.itemId))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

// Desconecta um banco: apaga na Pluggy da pessoa e aqui.
@injectable()
export class RemovePluggyItemController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const itemId = request.params?.itemId
            if (!itemId) throw new AppError('itemId não informado', 400)
            await this.pluggyService.removeItem(request.baseUserId ?? request.userId!, itemId)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ListPluggyInvestmentsController implements Controller {
    constructor(@inject(TOKENS.PluggyInvestmentService) private investmentService: IPluggyInvestmentUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.investmentService.list(request.baseUserId ?? request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

// Liga (ou desliga, com null) um investimento do banco a uma reserva.
@injectable()
export class LinkPluggyInvestmentController implements Controller {
    constructor(@inject(TOKENS.PluggyInvestmentService) private investmentService: IPluggyInvestmentUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const id = request.params?.id
            if (!id) throw new AppError('id não informado', 400)
            const parsed = linkInvestmentSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            return ok(await this.investmentService.linkToSavingsGoal(request.baseUserId ?? request.userId!, id, parsed.data.savingsGoalId))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

// Rota pública (sem login): quem chama é a Pluggy. Autenticada pelo segredo
// no header que registramos junto com o webhook. Responde na hora e
// sincroniza em segundo plano — a Pluggy espera 2xx em até 10s.
@injectable()
export class PluggyWebhookController implements Controller {
    constructor(@inject(TOKENS.PluggyWebhookService) private webhookService: IPluggyWebhookUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const connectionId = request.params?.connectionId
            if (!connectionId) return { statusCode: 404, body: { message: 'Conexão não encontrada' } }
            const receipt = await this.webhookService.receive(connectionId, request.headers?.[PLUGGY_WEBHOOK_SECRET_HEADER], request.body)
            if (receipt.statusCode === 404) return { statusCode: 404, body: { message: 'Conexão não encontrada' } }
            if (receipt.statusCode === 401) return { statusCode: 401, body: { message: 'Segredo do webhook inválido' } }
            return { statusCode: receipt.statusCode, body: { received: true } }
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetPluggyPendingCountController implements Controller {
    constructor(@inject(TOKENS.PluggyService) private pluggyService: IPluggyUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const count = await this.pluggyService.countPending(request.userId!)
            return ok({ count })
        } catch (error: any) {
            return handleError(error)
        }
    }
}
