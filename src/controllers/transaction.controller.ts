import { injectable, inject } from 'tsyringe'
import { ITransactionUseCase } from '../types/usecases/transaction.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { transactionSchema } from '../validators/transaction.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class ListTransactionsController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { month, type, status, cardId, categoryId, compact } = request.query || {}
            const result = await this.transactionService.findAll(request.userId!, { month, type, status, cardId, categoryId, compact: compact === '1' })
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetTransactionController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.transactionService.findById(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateTransactionController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = transactionSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const data = { ...parsed.data, date: new Date(parsed.data.date) }
            const result = await this.transactionService.create(request.userId!, data)
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateTransactionController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = transactionSchema.partial().safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const data = {
                ...parsed.data,
                date: parsed.data.date ? new Date(parsed.data.date) : undefined
            }

            const result = await this.transactionService.update(request.userId!, request.id!, data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteTransactionController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.transactionService.delete(request.userId!, request.id!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteAllTransactionsController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.transactionService.deleteAll(request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class MarkAsPaidController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { cardId, confirmDate, paidByUserId } = request.body || {}
            const result = await this.transactionService.markAsPaid(request.userId!, request.id!, cardId, confirmDate, paidByUserId)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CancelTransactionController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.transactionService.cancel(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CancelRecurrenceController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.transactionService.cancelRecurrence(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class PayFullInvoiceController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { cardId, month } = request.body || {}
            const result = await this.transactionService.payFullInvoice(request.userId!, cardId, month)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class PayPartialInvoiceController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { cardId, month, amount } = request.body || {}
            const result = await this.transactionService.payPartialInvoice(request.userId!, cardId, month, amount)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetPendingController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const creditCardIds = request.body?.creditCardIds || []
            const result = await this.transactionService.getPendingVisible(request.userId!, creditCardIds)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class TransferController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { fromCardId, toCardId, amount, description } = request.body || {}
            const result = await this.transactionService.transfer(request.userId!, fromCardId, toCardId, amount, description)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class TransferToFamilyMemberController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { fromCardId, toMemberId, toCardId, amount, description } = request.body || {}
            const result = await this.transactionService.transferToFamilyMember(request.userId!, { fromCardId, toMemberId, toCardId, amount, description })
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateTransactionForFamilyMemberController implements Controller {
    constructor(
        @inject(TOKENS.TransactionService)
        private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { toMemberId, toCardId, amount, date, type, description } = request.body || {}
            const result = await this.transactionService.createTransactionForFamilyMember(request.userId!, { toMemberId, toCardId, amount, date, type, description })
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
