import { injectable, inject } from 'tsyringe'
import { ISavingsUseCase } from '../types/usecases/savings.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { savingsSchema } from '../validators/savings.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class ListSavingsController implements Controller {
    constructor(
        @inject(TOKENS.SavingsService)
        private savingsService: ISavingsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.savingsService.findAll(request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetSavingsController implements Controller {
    constructor(
        @inject(TOKENS.SavingsService)
        private savingsService: ISavingsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.savingsService.findById(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateSavingsController implements Controller {
    constructor(
        @inject(TOKENS.SavingsService)
        private savingsService: ISavingsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = savingsSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.savingsService.create(request.userId!, parsed.data)
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateSavingsController implements Controller {
    constructor(
        @inject(TOKENS.SavingsService)
        private savingsService: ISavingsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = savingsSchema.partial().safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.savingsService.update(request.userId!, request.id!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteSavingsController implements Controller {
    constructor(
        @inject(TOKENS.SavingsService)
        private savingsService: ISavingsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.savingsService.delete(request.userId!, request.id!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
