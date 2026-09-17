import { injectable, inject } from 'tsyringe'
import { ITransactionImportUseCase } from '../types/usecases/transaction-import.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, badRequest, serverError } from '../presentation/protocols'
import { importPreviewSchema, confirmImportSchema } from '../validators/transaction-import.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class PreviewImportController implements Controller {
    constructor(
        @inject(TOKENS.TransactionImportService)
        private transactionImportService: ITransactionImportUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = importPreviewSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const file = request.file
            if (!file) return badRequest('Nenhum arquivo enviado')

            const result = await this.transactionImportService.preview(
                request.userId!,
                parsed.data.cardId,
                parsed.data.paymentMethod,
                file.buffer,
            )
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class ConfirmImportController implements Controller {
    constructor(
        @inject(TOKENS.TransactionImportService)
        private transactionImportService: ITransactionImportUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = confirmImportSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.transactionImportService.confirm(
                request.userId!,
                parsed.data.cardId,
                parsed.data.paymentMethod,
                parsed.data.rows,
            )
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
