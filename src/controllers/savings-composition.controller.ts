import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, noContent, created, serverError } from '../presentation/protocols'
import { ISavingsCompositionUseCase } from '../types/usecases/savings-composition.usecase'
import { addSourceSchema, updateSourceSchema, investmentAllocationsSchema } from '../validators/savings.validator'
import { ValidationException } from '../types/validation-exception'
import { AppError } from '../errors/AppError'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

function parse<T>(result: { success: true; data: T } | { success: false; error: { issues: any[] } }): T {
    if (!result.success) throw new ValidationException(result.error.issues)
    return result.data
}

@injectable()
export class ListSavingsAdjustmentsController implements Controller {
    constructor(@inject(TOKENS.SavingsCompositionService) private service: ISavingsCompositionUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.service.listAdjustments(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DismissSavingsAdjustmentController implements Controller {
    constructor(@inject(TOKENS.SavingsCompositionService) private service: ISavingsCompositionUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.service.dismissAdjustment(request.userId!, request.params.id)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class AddSavingsSourceController implements Controller {
    constructor(@inject(TOKENS.SavingsCompositionService) private service: ISavingsCompositionUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const data = parse(addSourceSchema.safeParse(request.body))
            return created(await this.service.addSource(request.userId!, data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdateSavingsSourceController implements Controller {
    constructor(@inject(TOKENS.SavingsCompositionService) private service: ISavingsCompositionUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const data = parse(updateSourceSchema.safeParse(request.body))
            await this.service.updateSource(request.userId!, request.params.id, data)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DeleteSavingsSourceController implements Controller {
    constructor(@inject(TOKENS.SavingsCompositionService) private service: ISavingsCompositionUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.service.deleteSource(request.userId!, request.params.id)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

// PUT /pluggy/investments/:id/allocations — divide o valor de um investimento do
// banco entre reservas. O que não for direcionado fica em Guardado.
@injectable()
export class SetInvestmentAllocationsController implements Controller {
    constructor(@inject(TOKENS.SavingsCompositionService) private service: ISavingsCompositionUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const id = request.params?.id
            if (!id) throw new AppError('id não informado', 400)
            const data = parse(investmentAllocationsSchema.safeParse(request.body))
            // A conexão com o banco é de uma pessoa: as reservas também têm de ser dela.
            await this.service.setInvestmentAllocations(request.baseUserId ?? request.userId!, id, data.allocations)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}
