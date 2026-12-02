import { inject, injectable } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, noContent, ok, serverError } from '../presentation/protocols'
import { IAssistantUseCase } from '../types/usecases/assistant.usecase'
import { ValidationException } from '../types/validation-exception'
import { chatSchema, listModelsSchema, saveConnectionSchema } from '../validators/assistant.validator'
import { SseController } from '../adapters/express-sse.adapter'
import { AiProviderId } from '../assistant/types'

// A chave e as conversas são de quem fez login (baseUserId); as conversas e
// as ações também ficam presas à conta ativa (userId: pessoal ou do casal).

function base(request: HttpRequest): string {
    return request.baseUserId ?? request.userId!
}

async function handle(work: () => Promise<HttpResponse>): Promise<HttpResponse> {
    try {
        return await work()
    } catch (error: any) {
        if (error instanceof ValidationException) throw error
        if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
        return serverError(error)
    }
}

function parse<T>(schema: { safeParse(data: unknown): { success: true; data: T } | { success: false; error: { issues: any[] } } }, data: unknown): T {
    const parsed = schema.safeParse(data)
    if (!parsed.success) throw new ValidationException(parsed.error.issues)
    return parsed.data
}

@injectable()
export class GetAssistantStatusController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.getStatus(base(request))))
    }
}

@injectable()
export class ListAssistantModelsController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => {
            const data = parse(listModelsSchema, request.body)
            return ok({ models: await this.service.listModels(base(request), data.provider as AiProviderId, data.apiKey) })
        })
    }
}

@injectable()
export class SaveAssistantConnectionController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => {
            const data = parse(saveConnectionSchema, request.body)
            return ok(await this.service.saveConnection(base(request), { ...data, provider: data.provider as AiProviderId }))
        })
    }
}

@injectable()
export class DeleteAssistantConnectionController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => {
            await this.service.deleteConnection(base(request))
            return noContent()
        })
    }
}

@injectable()
export class ListAssistantConversationsController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.listConversations(base(request), request.userId!)))
    }
}

@injectable()
export class GetAssistantConversationController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.getConversation(base(request), request.userId!, request.params.id)))
    }
}

@injectable()
export class DeleteAssistantConversationController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => {
            await this.service.deleteConversation(base(request), request.userId!, request.params.id)
            return noContent()
        })
    }
}

@injectable()
export class AssistantChatController implements SseController {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    async handle(request: HttpRequest) {
        const data = parse(chatSchema, request.body)
        try {
            return { session: await this.service.prepareChat(base(request), request.userId!, data) }
        } catch (error: any) {
            if (error.statusCode) return { error: { statusCode: error.statusCode, body: { message: error.message } } }
            return { error: serverError(error) }
        }
    }
}

@injectable()
export class ConfirmAssistantActionController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.confirmAction(base(request), request.userId!, request.params.id)))
    }
}

@injectable()
export class RejectAssistantActionController implements Controller {
    constructor(@inject(TOKENS.AssistantService) private service: IAssistantUseCase) { }

    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.rejectAction(base(request), request.userId!, request.params.id)))
    }
}
