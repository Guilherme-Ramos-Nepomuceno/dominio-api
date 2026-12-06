import { describe, it, expect } from 'vitest'
import {
    ok,
    created,
    noContent,
    badRequest,
    unauthorized,
    serverError
} from '../http'

describe('HTTP Protocols Helpers', () => {
    it('should return 200 OK', () => {
        expect(ok({ data: 'test' })).toEqual({ statusCode: 200, body: { data: 'test' } })
    })

    it('should return 201 Created', () => {
        expect(created({ id: 1 })).toEqual({ statusCode: 201, body: { id: 1 } })
    })

    it('should return 204 No Content', () => {
        expect(noContent()).toEqual({ statusCode: 204, body: null })
    })

    it('should return 400 Bad Request', () => {
        expect(badRequest('invalid data')).toEqual({ statusCode: 400, body: { message: 'invalid data' } })
    })

    it('should return 401 Unauthorized', () => {
        expect(unauthorized('unauthorized access')).toEqual({ statusCode: 401, body: { message: 'unauthorized access' } })
    })

    it('should return 500 Server Error', () => {
        const err = new Error('internal server error')
        expect(serverError(err)).toEqual({ statusCode: 500, body: { message: 'Erro interno do servidor' } })
    })
})
