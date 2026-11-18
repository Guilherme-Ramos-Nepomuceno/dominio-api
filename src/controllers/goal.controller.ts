import { injectable, inject } from 'tsyringe'
import { IGoalUseCase } from '../types/usecases/goal.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, created, noContent, serverError } from '../presentation/protocols'
import { goalSchema, goalAllocationSchema } from '../validators/goal.validator'
import { ValidationException } from '../types/validation-exception'

@injectable()
export class ListGoalsController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.goalService.findAll(request.userId!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetGoalController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.goalService.findById(request.userId!, request.id!)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class CreateGoalController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = goalSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const data = { ...parsed.data, deadline: parsed.data.deadline ? new Date(parsed.data.deadline) : undefined }
            const result = await this.goalService.create(request.userId!, data)
            return created(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class UpdateGoalController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = goalSchema.partial().safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const data = { ...parsed.data, deadline: parsed.data.deadline ? new Date(parsed.data.deadline) : undefined }
            const result = await this.goalService.update(request.userId!, request.id!, data)
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class DeleteGoalController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            await this.goalService.delete(request.userId!, request.id!)
            return noContent()
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

// PUT /goals/:id/allocations/:savingsGoalId — quanto da reserva vai para o objetivo.
@injectable()
export class AllocateGoalFundsController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const parsed = goalAllocationSchema.safeParse(request.body)
            if (!parsed.success) throw new ValidationException(parsed.error.issues)

            const result = await this.goalService.allocate(
                request.userId!,
                request.params.id,
                request.params.savingsGoalId,
                parsed.data.amount,
            )
            return ok(result)
        } catch (error: any) {
            if (error instanceof ValidationException) throw error
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class RemoveGoalAllocationController implements Controller {
    constructor(
        @inject(TOKENS.GoalService)
        private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const result = await this.goalService.removeAllocation(request.userId!, request.params.id, request.params.savingsGoalId)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
