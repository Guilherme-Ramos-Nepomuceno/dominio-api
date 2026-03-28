import { injectable, inject } from 'tsyringe'
import { ISyncUseCase } from '../types/usecases/sync.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { bulkSyncSchema } from '../validators/sync.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class BulkSyncController implements Controller {
    constructor(
        @inject(TOKENS.SyncService)
        private syncService: ISyncUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = bulkSyncSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.syncService.bulkSync(request.userId!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
