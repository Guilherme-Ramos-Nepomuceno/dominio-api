import { injectable, inject } from 'tsyringe'
import { ISettingUseCase } from '../types/usecases/setting.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { updateSettingSchema } from '../validators/setting.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class GetSettingController implements Controller {
    constructor(
        @inject(TOKENS.SettingService)
        private settingService: ISettingUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.settingService.get(request.userId!, request.baseUserId ?? request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpsertSettingController implements Controller {
    constructor(
        @inject(TOKENS.SettingService)
        private settingService: ISettingUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateSettingSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.settingService.upsert(request.userId!, parsed.data, request.baseUserId ?? request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
