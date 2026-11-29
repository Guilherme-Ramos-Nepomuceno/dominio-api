import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpResponse, created, serverError } from '../presentation/protocols'
import { IDemoUseCase } from '../types/usecases/demo.usecase'

// POST /auth/demo: cada visitante ganha a própria conta fictícia.
@injectable()
export class StartDemoController implements Controller {
    constructor(@inject(TOKENS.DemoService) private demoService: IDemoUseCase) { }

    async handle(): Promise<HttpResponse> {
        try {
            return created(await this.demoService.start())
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
