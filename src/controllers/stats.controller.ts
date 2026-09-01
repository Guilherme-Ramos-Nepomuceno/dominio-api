import { injectable, inject } from 'tsyringe'
import { IStatsUseCase } from '../types/usecases/stats.usecase'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'

@injectable()
export class GetMonthDataController implements Controller {
    constructor(
        @inject(TOKENS.StatsService)
        private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = request.params || {}
            const result = await this.statsService.getMonthData(request.userId!, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetTotalBalanceController implements Controller {
    constructor(
        @inject(TOKENS.StatsService)
        private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = request.params || {}
            const result = await this.statsService.getTotalBalance(request.userId!, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetCardInvoicesController implements Controller {
    constructor(
        @inject(TOKENS.StatsService)
        private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = request.params || {}
            const result = await this.statsService.getCardInvoices(request.userId!, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetCategoryBreakdownController implements Controller {
    constructor(
        @inject(TOKENS.StatsService)
        private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = request.params || {}
            const result = await this.statsService.getCategoryBreakdown(request.userId!, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}

@injectable()
export class GetCategoryAlertsController implements Controller {
    constructor(
        @inject(TOKENS.StatsService)
        private statsService: IStatsUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            const { year, month } = request.params || {}
            const result = await this.statsService.getCategoryAlerts(request.userId!, Number(year), Number(month))
            return ok(result)
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
