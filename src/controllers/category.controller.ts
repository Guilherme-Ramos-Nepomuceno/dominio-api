import { injectable, inject } from 'tsyringe'
import { ICategoryUseCase } from '../types/usecases/category.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { categorySchema } from '../validators/category.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class ListCategoriesController implements Controller {
    constructor(
        @inject(TOKENS.CategoryService)
        private categoryService: ICategoryUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.categoryService.findAll(request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetCategoryController implements Controller {
    constructor(
        @inject(TOKENS.CategoryService)
        private categoryService: ICategoryUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.categoryService.findById(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateCategoryController implements Controller {
    constructor(
        @inject(TOKENS.CategoryService)
        private categoryService: ICategoryUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = categorySchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.categoryService.create(request.userId!, parsed.data)
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateCategoryController implements Controller {
    constructor(
        @inject(TOKENS.CategoryService)
        private categoryService: ICategoryUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = categorySchema.partial().safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.categoryService.update(request.userId!, request.id!, parsed.data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteCategoryController implements Controller {
    constructor(
        @inject(TOKENS.CategoryService)
        private categoryService: ICategoryUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.categoryService.delete(request.userId!, request.id!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
