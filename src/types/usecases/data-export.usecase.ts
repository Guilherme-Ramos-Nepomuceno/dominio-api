// Arquivo da exportação: seções com nome em português (é para a pessoa ler) e
// os registros com os campos como estão no banco.
export interface DataExportDocument {
    formato: string
    versao: number
    geradoEm: string
    sobre: string
    conta: { id: string; nome: string | null; email: string | null; tipo: string; criadaEm: string; atualizadaEm: string }
    [secao: string]: unknown
}

export interface IDataExportUseCase {
    export(userId: string, now?: Date): Promise<DataExportDocument>
}
