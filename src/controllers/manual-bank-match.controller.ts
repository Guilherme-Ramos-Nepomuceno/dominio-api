import { injectable, inject } from 'tsyringe'
import { z } from 'zod'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IManualBankMatchUseCase } from '../types/usecases/manual-bank-match.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'

const bodySchema = z.object({ bankTransactionId: z.string().min(1) })

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

@injectable()
export class ListManualBankMatchesController implements Controller {
    constructor(@inject(TOKENS.ManualBankMatchService) private service: IManualBankMatchUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.service.listMatches(request.userId!, request.id!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class MergeManualWithBankController implements Controller {
    constructor(
        @inject(TOKENS.ManualBankMatchService) private service: IManualBankMatchUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = bodySchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)
            return ok(await this.service.merge(request.userId!, request.id!, parsed.data.bankTransactionId))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DismissManualBankMatchController implements Controller {
    constructor(
        @inject(TOKENS.ManualBankMatchService) private service: IManualBankMatchUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = bodySchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)
            await this.service.dismiss(request.userId!, request.id!, parsed.data.bankTransactionId)
            return ok({ dismissed: true })
        } catch (error: any) {
            return handleError(error)
        }
    }
}
