import { injectable, inject } from 'tsyringe'
import { ICardUseCase } from '../types/usecases/card.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { cardSchema, cardUpdateSchema, mergeCardSchema } from '../validators/card.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class ListCardsController implements Controller {
    constructor(
        @inject(TOKENS.CardService)
        private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.cardService.findAll(request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetCardController implements Controller {
    constructor(
        @inject(TOKENS.CardService)
        private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.cardService.findById(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateCardController implements Controller {
    constructor(
        @inject(TOKENS.CardService)
        private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = cardSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.cardService.create(request.userId!, parsed.data)
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateCardController implements Controller {
    constructor(
        @inject(TOKENS.CardService)
        private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = cardUpdateSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.cardService.update(request.userId!, request.id!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class MergeCardController implements Controller {
    constructor(
        @inject(TOKENS.CardService)
        private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = mergeCardSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.cardService.merge(request.userId!, request.id!, parsed.data.mergeCardId)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteCardController implements Controller {
    constructor(
        @inject(TOKENS.CardService)
        private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.cardService.delete(request.userId!, request.id!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
