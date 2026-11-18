import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { ITransactionUseCase } from '../types/usecases/transaction.usecase'
import { ICardUseCase } from '../types/usecases/card.usecase'
import { ICategoryUseCase } from '../types/usecases/category.usecase'
import { IGoalUseCase } from '../types/usecases/goal.usecase'
import { ISavingsUseCase } from '../types/usecases/savings.usecase'
import { IStatsUseCase } from '../types/usecases/stats.usecase'

// Todos os controllers deste arquivo são somente leitura: expõem os dados de um
// membro da família (parceiro) para quem tem acesso de leitura, sem nenhuma rota
// de escrita equivalente.

@injectable()
export class GetFamilyMemberTransactionsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.TransactionService) private transactionService: ITransactionUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const { month, type, status, cardId, categoryId, compact } = request.query || {}
            const result = await this.transactionService.findAll(memberId, { month, type, status, cardId, categoryId, compact: compact === '1' })
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberCardsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.CardService) private cardService: ICardUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const result = await this.cardService.findAll(memberId)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberCategoriesController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.CategoryService) private categoryService: ICategoryUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const result = await this.categoryService.findAll(memberId)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberGoalsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.GoalService) private goalService: IGoalUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const result = await this.goalService.findAll(memberId)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberSavingsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.SavingsService) private savingsService: ISavingsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const result = await this.savingsService.findAll(memberId)
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberMonthDataController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.StatsService) private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const { year, month } = request.params || {}
            const result = await this.statsService.getMonthData(memberId, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberTotalBalanceController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.StatsService) private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const { year, month } = request.params || {}
            const result = await this.statsService.getTotalBalance(memberId, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberCardInvoicesController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.StatsService) private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const { year, month } = request.params || {}
            const result = await this.statsService.getCardInvoices(memberId, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberCategoryBreakdownController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.StatsService) private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const { year, month } = request.params || {}
            const result = await this.statsService.getCategoryBreakdown(memberId, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetFamilyMemberCategoryAlertsController implements Controller {
    constructor(
        @inject(TOKENS.FamilyAccessService) private familyAccess: IFamilyAccessUseCase,
        @inject(TOKENS.StatsService) private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const memberId = request.params?.userId
            await this.familyAccess.assertCanRead(request.userId!, memberId)

            const { year, month } = request.params || {}
            const result = await this.statsService.getCategoryAlerts(memberId, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
