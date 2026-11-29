import { injectable, inject } from 'tsyringe'
import { IUserUseCase } from '../types/usecases/user.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, noContent, serverError } from '../presentation/protocols'
import { acceptTermsSchema, deleteAccountSchema, updateProfileSchema } from '../validators/user.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class GetProfileController implements Controller {
    constructor(
        @inject(TOKENS.UserService)
        private userService: IUserUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            // Sempre quem fez login: com a conta do casal ativa, o perfil continua sendo o da pessoa.
            const result = await this.userService.getProfile(request.baseUserId ?? request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateProfileController implements Controller {
    constructor(
        @inject(TOKENS.UserService)
        private userService: IUserUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateProfileSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.userService.updateProfile(request.baseUserId ?? request.userId!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteAccountController implements Controller {
    constructor(
        @inject(TOKENS.UserService)
        private userService: IUserUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = deleteAccountSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            // Quem fez login, mesmo com a conta do casal ativa no header.
            await this.userService.deleteAccount(request.baseUserId ?? request.userId!, parsed.data.password)
            return noContent()
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class AcceptTermsController implements Controller {
    constructor(
        @inject(TOKENS.UserService)
        private userService: IUserUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = acceptTermsSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.userService.acceptTerms(request.baseUserId ?? request.userId!, parsed.data.version)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

// "Me avise quando chegar" da conexão direta (PRD-002, 5.10): sempre de quem
// fez login, mesmo com a conta do casal ativa.
@injectable()
export class RegisterBankDirectInterestController implements Controller {
    constructor(
        @inject(TOKENS.UserService)
        private userService: IUserUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.userService.registerBankDirectInterest(request.baseUserId ?? request.userId!))
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
