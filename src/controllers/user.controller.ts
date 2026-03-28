import { injectable, inject } from 'tsyringe'
import { IUserUseCase } from '../types/usecases/user.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, noContent, serverError } from '../presentation/protocols'
import { updateProfileSchema } from '../validators/user.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class GetProfileController implements Controller {
    constructor(
        @inject(TOKENS.UserService)
        private userService: IUserUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.userService.getProfile(request.userId!)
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

            const result = await this.userService.updateProfile(request.userId!, parsed.data)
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
            await this.userService.deleteAccount(request.userId!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
