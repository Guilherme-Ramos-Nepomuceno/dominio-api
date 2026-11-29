import { injectable, inject } from 'tsyringe'
import { IFamilyUseCase } from '../types/usecases/family.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { AppError } from '../errors/AppError'
import { ValidationException } from '../types/validation-exception'
import { updateFamilySettingsSchema, createSettlementSchema, monthParamSchema } from '../validators/family.validator'

@injectable()
export class ListFamilyController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.familyService.listFamily(request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateInviteController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.familyService.createInvite(request.userId!)
            return created(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class AcceptInviteController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const token = request.params?.token
            if (!token) throw new AppError('Token de convite não informado', 400)

            const result = await this.familyService.acceptInvite(request.userId!, token)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateCoupleAccountController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.familyService.createCoupleAccount(request.userId!)
            return created(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateFamilySettingsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateFamilySettingsSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            // A divisão é decisão das pessoas: vale o usuário logado, não a conta ativa.
            const result = await this.familyService.updateSettings(request.baseUserId ?? request.userId!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class ListCoupleSettlementsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = monthParamSchema.safeParse(request.params?.month)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            const result = await this.familyService.listSettlements(request.userId!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateCoupleSettlementController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = createSettlementSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            const result = await this.familyService.createSettlement(request.baseUserId ?? request.userId!, parsed.data)
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

// Sempre quem fez login: a conta do casal ativa no header não sai do casal.
@injectable()
export class LeaveFamilyController implements Controller {
    constructor(
        @inject(TOKENS.FamilyService)
        private familyService: IFamilyUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.familyService.leaveFamily(request.baseUserId ?? request.userId!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
