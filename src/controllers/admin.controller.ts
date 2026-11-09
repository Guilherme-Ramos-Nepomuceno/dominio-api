import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IAdminUseCase } from '../types/usecases/admin.usecase'
import { adminMetricsQuerySchema, adminEventsQuerySchema } from '../validators/admin.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

// Não exige admin — o front usa pra decidir se mostra o link do painel.
@injectable()
export class GetAdminMeController implements Controller {
    constructor(@inject(TOKENS.AdminService) private adminService: IAdminUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const isAdmin = await this.adminService.isAdmin(request.baseUserId ?? request.userId!)
            return ok({ isAdmin })
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetAdminMetricsController implements Controller {
    constructor(@inject(TOKENS.AdminService) private adminService: IAdminUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = adminMetricsQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            return ok(await this.adminService.getMetrics(parsed.data.weeks))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ListAdminEventsController implements Controller {
    constructor(@inject(TOKENS.AdminService) private adminService: IAdminUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = adminEventsQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            return ok(await this.adminService.listEvents(parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetAdminOverviewController implements Controller {
    constructor(@inject(TOKENS.AdminService) private adminService: IAdminUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = adminMetricsQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            return ok(await this.adminService.getOverview(parsed.data.weeks))
        } catch (error: any) {
            return handleError(error)
        }
    }
}
