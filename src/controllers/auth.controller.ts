import { injectable, inject } from 'tsyringe'
import { IAuthUseCase } from '../types/usecases/auth.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, serverError } from '../presentation/protocols'
import { registerSchema, loginSchema } from '../validators/auth.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class RegisterController implements Controller {
    constructor(
        @inject(TOKENS.AuthService)
        private authService: IAuthUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = registerSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.authService.register(
                parsed.data.email,
                parsed.data.password,
                parsed.data.name
            )
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class LoginController implements Controller {
    constructor(
        @inject(TOKENS.AuthService)
        private authService: IAuthUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = loginSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.authService.login(parsed.data.email, parsed.data.password)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
