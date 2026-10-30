import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, noContent, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IEventUseCase } from '../types/usecases/event.usecase'
import { trackEventSchema } from '../validators/event.validator'

// Evento de uso enviado pelo front — gravado no usuário que fez login (a
// pessoa), não na conta do casal que estiver selecionada.
@injectable()
export class TrackEventController implements Controller {
    constructor(@inject(TOKENS.EventService) private eventService: IEventUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = trackEventSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.eventService.track(request.baseUserId ?? request.userId!, parsed.data.name, parsed.data.properties)
            return noContent()
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
