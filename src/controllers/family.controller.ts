import { injectable, inject } from 'tsyringe'
import { IFamilyUseCase } from '../types/usecases/family.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, serverError } from '../presentation/protocols'
import { AppError } from '../errors/AppError'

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
