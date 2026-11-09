import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { ICategoryRuleUseCase } from '../types/usecases/category-rule.usecase'
import { ICategorizationUseCase } from '../types/usecases/categorization.usecase'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { createCategoryRuleSchema, updateCategoryRuleSchema, pluggyCategoryMapSchema, genericTermsSchema } from '../validators/category-rule.validator'

function handleError(error: any): HttpResponse {
    if (error instanceof ValidationException) throw error
    if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
    return serverError(error)
}

async function assertWrite(familyAccess: IFamilyAccessUseCase, request: HttpRequest): Promise<void> {
    await familyAccess.assertCanWrite(request.baseUserId ?? request.userId!, request.userId!)
}

@injectable()
export class ListCategoryRulesController implements Controller {
    constructor(@inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.ruleService.list(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class CreateCategoryRuleController implements Controller {
    constructor(
        @inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = createCategoryRuleSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return created(await this.ruleService.create(request.userId!, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class UpdateCategoryRuleController implements Controller {
    constructor(
        @inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = updateCategoryRuleSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return ok(await this.ruleService.update(request.userId!, request.id!, parsed.data))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DeleteCategoryRuleController implements Controller {
    constructor(
        @inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await assertWrite(this.familyAccess, request)
            await this.ruleService.delete(request.userId!, request.id!)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetPluggyCategoryMapController implements Controller {
    constructor(@inject(TOKENS.CategorizationService) private categorizationService: ICategorizationUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.categorizationService.listPluggyCategoryMap(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class SetPluggyCategoryMapController implements Controller {
    constructor(
        @inject(TOKENS.CategorizationService) private categorizationService: ICategorizationUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = pluggyCategoryMapSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            const raw = String(request.params?.pluggyCategory ?? '')
            let pluggyCategory = raw
            try {
                pluggyCategory = decodeURIComponent(raw)
            } catch {
                // Já veio decodificado (com "%" literal no nome) — usa como está.
            }
            return ok(await this.categorizationService.setPluggyCategoryMap(request.userId!, pluggyCategory, parsed.data.categoryId))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class ListRuleSuggestionsController implements Controller {
    constructor(@inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.ruleService.suggestions(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class DismissRuleSuggestionController implements Controller {
    constructor(
        @inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const merchantKey = typeof request.body?.merchantKey === 'string' ? request.body.merchantKey : ''
            if (!merchantKey.trim()) return { statusCode: 400, body: { message: 'Informe o merchantKey' } }
            await assertWrite(this.familyAccess, request)
            await this.ruleService.dismissSuggestion(request.userId!, merchantKey)
            return noContent()
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class GetGenericTermsController implements Controller {
    constructor(@inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.ruleService.getGenericTerms(request.userId!))
        } catch (error: any) {
            return handleError(error)
        }
    }
}

@injectable()
export class SetGenericTermsController implements Controller {
    constructor(
        @inject(TOKENS.CategoryRuleService) private ruleService: ICategoryRuleUseCase,
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = genericTermsSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)
            await assertWrite(this.familyAccess, request)
            return ok(await this.ruleService.setGenericTerms(request.userId!, parsed.data.terms))
        } catch (error: any) {
            return handleError(error)
        }
    }
}
