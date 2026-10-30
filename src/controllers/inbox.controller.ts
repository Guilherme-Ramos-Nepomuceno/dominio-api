import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IInboxUseCase } from '../types/usecases/inbox.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { categorizeSchema } from '../validators/inbox.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

@injectable()
export class GetInboxController implements Controller {
    constructor(@inject(TOKENS.InboxService) private inboxService: IInboxUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.inboxService.getInbox(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetInboxCountController implements Controller {
    constructor(@inject(TOKENS.InboxService) private inboxService: IInboxUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const count = await this.inboxService.countInbox(request.userId!)
            return ok({ count })
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class CategorizeTransactionsController implements Controller {
    constructor(
        @inject(TOKENS.InboxService) private inboxService: IInboxUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = categorizeSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            // Escrita na conta ativa: o auth middleware já checou isso ao trocar
            // pra conta do casal, mas a regra fica explícita aqui também (mesmo
            // critério das outras escritas — só a conta do casal é gravável por
            // outro membro, nunca a conta pessoal do parceiro).
            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)

            const result = await this.inboxService.categorize(request.userId!, parsed.data.transactionIds, parsed.data.categoryId)
            return ok(result)
        } catch (error: any) {
            return handleError(error)
        }
    }
}
