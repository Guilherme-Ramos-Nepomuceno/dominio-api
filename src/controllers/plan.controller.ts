import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IPlanUseCase } from '../types/usecases/plan.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { updatePlanSchema, weekQuerySchema, closePlanSchema, saveWeekLeftoverSchema } from '../validators/plan.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

function yearMonth(request: HttpRequest): { year: number; month: number } {
    return { year: Number(request.params?.year), month: Number(request.params?.month) }
}

@injectable()
export class GetPlanController implements Controller {
    constructor(@inject(TOKENS.PlanService) private planService: IPlanUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = yearMonth(request)
            return ok(await this.planService.getPlan(request.userId!, year, month))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdatePlanController implements Controller {
    constructor(
        @inject(TOKENS.PlanService) private planService: IPlanUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updatePlanSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)

            const { year, month } = yearMonth(request)
            return ok(await this.planService.updatePlan(request.userId!, year, month, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ConfirmPlanController implements Controller {
    constructor(
        @inject(TOKENS.PlanService) private planService: IPlanUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)

            const { year, month } = yearMonth(request)
            return ok(await this.planService.confirmPlan(request.userId!, year, month))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetWeekController implements Controller {
    constructor(@inject(TOKENS.PlanService) private planService: IPlanUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = weekQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            const { year, month } = yearMonth(request)
            return ok(await this.planService.getWeek(request.userId!, year, month, parsed.data.date))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

// Mesmo acesso das outras leituras do plano (conta ativa do usuário logado).
@injectable()
export class GetWinsController implements Controller {
    constructor(@inject(TOKENS.PlanService) private planService: IPlanUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = weekQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            const { year, month } = yearMonth(request)
            return ok(await this.planService.getWins(request.userId!, year, month, parsed.data.date))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetClosingSummaryController implements Controller {
    constructor(@inject(TOKENS.PlanService) private planService: IPlanUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = yearMonth(request)
            return ok(await this.planService.getClosingSummary(request.userId!, year, month))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ClosePlanController implements Controller {
    constructor(
        @inject(TOKENS.PlanService) private planService: IPlanUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = closePlanSchema.safeParse(request.body ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)

            const { year, month } = yearMonth(request)
            return ok(await this.planService.closePlan(request.userId!, year, month, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class SaveWeekLeftoverController implements Controller {
    constructor(
        @inject(TOKENS.PlanService) private planService: IPlanUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = saveWeekLeftoverSchema.safeParse(request.body ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)

            const { year, month } = yearMonth(request)
            return ok(await this.planService.saveWeekLeftover(request.userId!, year, month, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}
