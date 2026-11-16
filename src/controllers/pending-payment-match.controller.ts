import { injectable, inject } from 'tsyringe'
import { z } from 'zod'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IPendingPaymentMatchUseCase } from '../types/usecases/pending-payment-match.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'

const bodySchema = z.object({ transactionId: z.string().min(1) })

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

@injectable()
export class ListPendingPaymentMatchesController implements Controller {
    constructor(@inject(TOKENS.PendingPaymentMatchService) private service: IPendingPaymentMatchUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.service.listMatches(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class SettlePendingWithPaymentController implements Controller {
    constructor(
        @inject(TOKENS.PendingPaymentMatchService) private service: IPendingPaymentMatchUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = bodySchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)
            await this.service.settle(request.userId!, request.id!, parsed.data.transactionId)
            return ok({ settled: true })
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DismissPendingPaymentMatchController implements Controller {
    constructor(
        @inject(TOKENS.PendingPaymentMatchService) private service: IPendingPaymentMatchUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = bodySchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)
            await this.service.dismiss(request.userId!, request.id!, parsed.data.transactionId)
            return ok({ dismissed: true })
        } catch (error: any) {
            return handleError(error)
        }
    }
}
