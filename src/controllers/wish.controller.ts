import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { IWishUseCase } from '../types/usecases/wish.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { createWishSchema, updateWishSchema, reorderWishesSchema, buyWishSchema, yearMonthQuerySchema } from '../validators/plan.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

// Escrita na conta ativa: o auth middleware já checou isso ao trocar pra
// conta do casal, mas a regra fica explícita (mesmo critério do inbox).
async function assertWrite(familyAccess: IFamilyAccessUseCase, request: HttpRequest): Promise<void> {
    await familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)
}

@injectable()
export class ListWishesController implements Controller {
    constructor(@inject(TOKENS.WishService) private wishService: IWishUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = yearMonthQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            return ok(await this.wishService.list(request.userId!, parsed.data.year, parsed.data.month))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class CreateWishController implements Controller {
    constructor(
        @inject(TOKENS.WishService) private wishService: IWishUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = createWishSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return created(await this.wishService.create(request.userId!, request.baseUserId ?? request.userId!, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdateWishController implements Controller {
    constructor(
        @inject(TOKENS.WishService) private wishService: IWishUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateWishSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return ok(await this.wishService.update(request.userId!, request.id!, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DeleteWishController implements Controller {
    constructor(
        @inject(TOKENS.WishService) private wishService: IWishUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await assertWrite(this.familyAccess, request)
            return ok(await this.wishService.remove(request.userId!, request.id!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ReorderWishesController implements Controller {
    constructor(
        @inject(TOKENS.WishService) private wishService: IWishUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = reorderWishesSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return ok(await this.wishService.reorder(request.userId!, parsed.data.ids))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetWishCandidatesController implements Controller {
    constructor(@inject(TOKENS.WishService) private wishService: IWishUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.wishService.candidates(request.userId!, request.id!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class WishToGoalController implements Controller {
    constructor(
        @inject(TOKENS.WishService) private wishService: IWishUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await assertWrite(this.familyAccess, request)
            return ok(await this.wishService.toGoal(request.userId!, request.id!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class BuyWishController implements Controller {
    constructor(
        @inject(TOKENS.WishService) private wishService: IWishUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = buyWishSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return ok(await this.wishService.buy(request.userId!, request.id!, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}
