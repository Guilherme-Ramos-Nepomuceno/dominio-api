import { inject, injectable } from 'tsyringe'
import { z } from 'zod'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, created, noContent, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { McpAccessService } from '../services/mcp-access.service'

// Tela de "Conectar outras IAs": acessos ativos, token pessoal e a aprovação
// de um pedido OAuth. O acesso é de quem fez login (baseUserId) para a conta
// ativa (userId: pessoal ou do casal).

const createTokenSchema = z.object({
    name: z.string().trim().min(1, 'Dê um nome (ex: Claude Code no notebook)').max(60),
    write: z.boolean(),
})

const approveSchema = z.object({ write: z.boolean() })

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

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
    const parsed = schema.safeParse(data)
    if (!parsed.success) throw new ValidationException(parsed.error.issues)
    return parsed.data
}

@injectable()
export class GetMcpAccessController implements Controller {
    constructor(@inject(TOKENS.McpAccessService) private service: McpAccessService) { }
    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.getAccess(base(request))))
    }
}

@injectable()
export class CreateMcpTokenController implements Controller {
    constructor(@inject(TOKENS.McpAccessService) private service: McpAccessService) { }
    handle(request: HttpRequest) {
        return handle(async () => {
            const data = parse(createTokenSchema, request.body)
            return created(await this.service.createPersonalToken(base(request), request.userId!, data))
        })
    }
}

@injectable()
export class RevokeMcpTokenController implements Controller {
    constructor(@inject(TOKENS.McpAccessService) private service: McpAccessService) { }
    handle(request: HttpRequest) {
        return handle(async () => {
            await this.service.revokeAccess(base(request), request.params.id)
            return noContent()
        })
    }
}

@injectable()
export class GetMcpAuthRequestController implements Controller {
    constructor(@inject(TOKENS.McpAccessService) private service: McpAccessService) { }
    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.getAuthRequest(request.params.id)))
    }
}

@injectable()
export class ApproveMcpAuthRequestController implements Controller {
    constructor(@inject(TOKENS.McpAccessService) private service: McpAccessService) { }
    handle(request: HttpRequest) {
        return handle(async () => {
            const data = parse(approveSchema, request.body)
            return ok(await this.service.approveAuthRequest(request.params.id, base(request), request.userId!, data.write))
        })
    }
}

@injectable()
export class DenyMcpAuthRequestController implements Controller {
    constructor(@inject(TOKENS.McpAccessService) private service: McpAccessService) { }
    handle(request: HttpRequest) {
        return handle(async () => ok(await this.service.denyAuthRequest(request.params.id)))
    }
}
