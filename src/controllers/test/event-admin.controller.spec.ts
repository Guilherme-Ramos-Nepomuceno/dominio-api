import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TrackEventController } from '../event.controller'
import { GetAdminMeController, GetAdminMetricsController, ListAdminEventsController } from '../admin.controller'
import { AdminMiddleware } from '../../middlewares/admin.middleware'
import { expressMiddlewareAdapter } from '../../adapters/express-middleware.adapter'
import { ValidationException } from '../../types/validation-exception'

describe('TrackEventController', () => {
    let mockEventService: any
    let sut: TrackEventController

    beforeEach(() => {
        mockEventService = { track: vi.fn().mockResolvedValue(undefined), trackSafe: vi.fn() }
        sut = new TrackEventController(mockEventService)
    })

    it('grava no usuário que fez login (não na conta do casal) e devolve 204', async () => {
        const response = await sut.handle({
            userId: 'couple-1',
            baseUserId: 'user-1',
            body: { name: 'transaction_created', properties: { source: 'quick', hasCategory: false } },
        })

        expect(response.statusCode).toBe(204)
        expect(mockEventService.track).toHaveBeenCalledWith('user-1', 'transaction_created', { source: 'quick', hasCategory: false })
    })

    it.each([
        ['nome inválido', { name: 'App Opened' }],
        ['nome curto demais', { name: 'a' }],
        ['valor que não é escalar', { name: 'inbox_viewed', properties: { count: { nested: 1 } } }],
        ['mais de 20 propriedades', { name: 'inbox_viewed', properties: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, i])) }],
        ['valor monetário', { name: 'transaction_created', properties: { amount: 10 } }],
        ['descrição', { name: 'transaction_created', properties: { description: 'Padaria' } }],
        ['texto longo', { name: 'transaction_created', properties: { source: 'x'.repeat(65) } }],
    ])('recusa %s', async (_label, body) => {
        await expect(sut.handle({ userId: 'u', body })).rejects.toThrow(ValidationException)
        expect(mockEventService.track).not.toHaveBeenCalled()
    })

    it('aceita os eventos que o front envia', async () => {
        for (const body of [
            { name: 'app_opened' },
            { name: 'quick_add_opened' },
            { name: 'inbox_viewed', properties: { count: 4 } },
            { name: 'inbox_categorized', properties: { count: 3, acceptedSuggestion: true } },
            { name: 'pluggy_auto_sync', properties: { created: 2, skipped: false } },
        ]) {
            expect((await sut.handle({ userId: 'u', body })).statusCode).toBe(204)
        }
    })
})

describe('Admin controllers', () => {
    let mockAdminService: any

    beforeEach(() => {
        mockAdminService = {
            isAdmin: vi.fn().mockResolvedValue(false),
            getMetrics: vi.fn().mockResolvedValue({ weekly: [] }),
            listEvents: vi.fn().mockResolvedValue([]),
        }
    })

    it('GET /admin/me usa o usuário que fez login', async () => {
        const response = await new GetAdminMeController(mockAdminService).handle({ userId: 'couple-1', baseUserId: 'user-1' })

        expect(mockAdminService.isAdmin).toHaveBeenCalledWith('user-1')
        expect(response).toEqual({ statusCode: 200, body: { isAdmin: false } })
    })

    it('GET /admin/metrics usa 8 semanas por padrão e valida o limite', async () => {
        await new GetAdminMetricsController(mockAdminService).handle({ query: {} })
        expect(mockAdminService.getMetrics).toHaveBeenCalledWith(8)

        await new GetAdminMetricsController(mockAdminService).handle({ query: { weeks: '4' } })
        expect(mockAdminService.getMetrics).toHaveBeenLastCalledWith(4)

        await expect(new GetAdminMetricsController(mockAdminService).handle({ query: { weeks: '100' } })).rejects.toThrow(ValidationException)
    })

    it('GET /admin/events converte filtros da query', async () => {
        await new ListAdminEventsController(mockAdminService).handle({ query: { name: 'app_opened', from: '2026-10-01', limit: '10' } })

        expect(mockAdminService.listEvents).toHaveBeenCalledWith({ name: 'app_opened', from: new Date('2026-10-01'), limit: 10 })
    })
})

describe('AdminMiddleware + adapter', () => {
    const run = async (isAdmin: boolean, req: any) => {
        const adminService: any = { isAdmin: vi.fn().mockResolvedValue(isAdmin) }
        const handler = expressMiddlewareAdapter(new AdminMiddleware(adminService))
        const res: any = { status: vi.fn().mockReturnThis(), json: vi.fn() }
        const next = vi.fn()
        await handler(req, res, next)
        return { adminService, res, next }
    }

    it('libera admin (checando o usuário que fez login)', async () => {
        const { adminService, next, res } = await run(true, { headers: {}, userId: 'couple-1', baseUserId: 'user-1' })

        expect(adminService.isAdmin).toHaveBeenCalledWith('user-1')
        expect(next).toHaveBeenCalled()
        expect(res.status).not.toHaveBeenCalled()
    })

    it('devolve 403 pra quem não é admin', async () => {
        const { next, res } = await run(false, { headers: {}, userId: 'user-1', baseUserId: 'user-1' })

        expect(next).not.toHaveBeenCalled()
        expect(res.status).toHaveBeenCalledWith(403)
    })

    it('não deixa um header sobrescrever o usuário autenticado', async () => {
        const { adminService } = await run(true, { headers: { baseuserid: 'hacker', userId: 'hacker' }, userId: 'user-1', baseUserId: 'user-1' })

        expect(adminService.isAdmin).toHaveBeenCalledWith('user-1')
    })
})
