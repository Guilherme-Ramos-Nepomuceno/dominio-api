import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { Controller, HttpRequest, HttpResponse, ok, serverError } from '../presentation/protocols'
import { IDataExportUseCase } from '../types/usecases/data-export.usecase'

// GET /users/me/export: exporta a conta ATIVA. Pessoal por padrão; com a conta
// do casal no header (o auth já conferiu que a pessoa é do casal), exporta a
// conta do casal. O parceiro em modo leitura nunca é exportado por aqui.
@injectable()
export class ExportDataController implements Controller {
    constructor(
        @inject(TOKENS.DataExportService)
        private dataExportService: IDataExportUseCase
    ) { }

    async handle(request: HttpRequest): Promise<HttpResponse> {
        try {
            return ok(await this.dataExportService.export(request.userId!))
        } catch (error: any) {
            if (error.statusCode) return { statusCode: error.statusCode, body: { message: error.message } }
            return serverError(error)
        }
    }
}
