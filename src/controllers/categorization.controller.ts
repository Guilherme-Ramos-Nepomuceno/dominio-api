import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { ICategorizationUseCase, SuggestEndpointResponse } from '../types/usecases/categorization.usecase'
import { suggestCategoryQuerySchema } from '../validators/categorization.validator'

// Sugestão pro lançamento rápido: categoria provável pra descrição digitada +
// atalhos das categorias mais usadas naquele momento.
@injectable()
export class SuggestCategoryController implements Controller {
    constructor(@inject(TOKENS.CategorizationService) private categorizationService: ICategorizationUseCase) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = suggestCategoryQuerySchema.safeParse(request.query ?? {})
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const { description, type } = parsed.data
            const [suggestion, frequent] = await Promise.all([
                this.categorizationService.suggest(request.userId!, description, type),
                this.categorizationService.frequentCategories(request.userId!, type),
            ])

            const body: SuggestEndpointResponse = { suggestion, frequent }
            return ok(body)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
