export interface HttpRequest {
    body?: any
    params?: any
    query?: any
    userId?: string
    // Usuário que fez login — difere de `userId` quando a requisição opera na
    // conta do casal (header x-account-id).
    baseUserId?: string
    [key: string]: any
}

export interface HttpResponse {
    statusCode: number
    body: any
}

export const ok = (body: any): HttpResponse => ({ statusCode: 200, body })
export const created = (body: any): HttpResponse => ({ statusCode: 201, body })
export const noContent = (): HttpResponse => ({ statusCode: 204, body: null })
export const badRequest = (message: string): HttpResponse => ({ statusCode: 400, body: { message } })
export const unauthorized = (message = 'Não autorizado'): HttpResponse => ({ statusCode: 401, body: { message } })
export const forbidden = (message = 'Acesso negado'): HttpResponse => ({ statusCode: 403, body: { message } })
export const notFound = (message = 'Recurso não encontrado'): HttpResponse => ({ statusCode: 404, body: { message } })
export const conflict = (message: string): HttpResponse => ({ statusCode: 409, body: { message } })
// Erro inesperado: detalhe (mensagem do Prisma, stack) só no log do servidor —
// pro cliente vai uma mensagem genérica, igual ao errorMiddleware.
export const serverError = (error: Error): HttpResponse => {
    console.error('[ERROR]', error)
    return { statusCode: 500, body: { message: 'Erro interno do servidor' } }
}
