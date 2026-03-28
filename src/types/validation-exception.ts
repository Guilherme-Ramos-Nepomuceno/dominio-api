export class ValidationException extends Error {
    public readonly statusCode: number
    public readonly issues: any[]
    public readonly code: string

    constructor(issues: any[]) {
        super('Erro de validação')
        this.name = 'ValidationException'
        this.statusCode = 422
        this.issues = issues
        this.code = 'VALIDATION_ERROR'
    }
}
