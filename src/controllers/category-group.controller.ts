import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { ICategoryGroupUseCase } from '../types/usecases/category-group.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { updateCategoryGroupSchema } from '../validators/category-group.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

@injectable()
export class ListCategoryGroupsController implements Controller {
    constructor(@inject(TOKENS.CategoryGroupService) private categoryGroupService: ICategoryGroupUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.categoryGroupService.list(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdateCategoryGroupController implements Controller {
    constructor(
        @inject(TOKENS.CategoryGroupService) private categoryGroupService: ICategoryGroupUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateCategoryGroupSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            await this.familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)

            return ok(await this.categoryGroupService.update(request.userId!, request.id!, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}
