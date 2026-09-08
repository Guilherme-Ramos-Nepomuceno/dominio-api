import { injectable, inject } from 'tsyringe'
import { IInvoiceUseCase } from '../types/usecases/invoice.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { updateInvoiceSchema, moveTransactionInvoiceSchema } from '../validators/invoice.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class GetInvoiceController implements Controller {
    constructor(
        @inject(TOKENS.InvoiceService)
        private invoiceService: IInvoiceUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { cardId, year, month } = request.params || {}
            const result = await this.invoiceService.getOrCreateInvoice(request.userId!, cardId, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateInvoiceController implements Controller {
    constructor(
        @inject(TOKENS.InvoiceService)
        private invoiceService: IInvoiceUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateInvoiceSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const { cardId, year, month } = request.params || {}
            const result = await this.invoiceService.updateInvoice(request.userId!, cardId, Number(year), Number(month), parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class MoveTransactionInvoiceController implements Controller {
    constructor(
        @inject(TOKENS.InvoiceService)
        private invoiceService: IInvoiceUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = moveTransactionInvoiceSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.invoiceService.moveTransactionInvoice(request.userId!, request.id!, parsed.data.direction)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
