import { NextFunction, Request, Response } from 'express'
import { HttpRequest, HttpResponse } from '../presentation/protocols'
import { ValidationException } from '../types/validation-exception'
import { ChatSession } from '../types/usecases/assistant.usecase'

// Rota que responde em stream (Server-Sent Events). O controller confere
// tudo antes (erro vira HTTP normal, com status); depois que o stream abre, os
// erros vão como evento `error` dentro dele.

export interface SseController {
    handle(request: HttpRequest): Promise<{ error: HttpResponse } | { session: ChatSession }>
}

const HEARTBEAT_MS = 15_000

export const expressSseAdapter = (controller: SseController) => {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const request: HttpRequest = {
            body: req.body || {},
            params: req.params || {},
            query: req.query || {},
            userId: (req as any).userId,
            baseUserId: (req as any).baseUserId,
            headers: req.headers || {},
        }

        let prepared: Awaited<ReturnType<SseController['handle']>>
        try {
            prepared = await controller.handle(request)
        } catch (error) {
            if (error instanceof ValidationException) {
                res.status(error.statusCode).json({ error: 'ValidationException', issues: error.issues, code: error.code })
                return
            }
            next(error)
            return
        }

        if ('error' in prepared) {
            res.status(prepared.error.statusCode).json({ error: prepared.error.body?.message })
            return
        }

        res.status(200)
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache, no-transform')
        res.setHeader('Connection', 'keep-alive')
        // Proxies (nginx/Render) não seguram o stream.
        res.setHeader('X-Accel-Buffering', 'no')
        res.flushHeaders()

        // A pessoa fechou a tela ou apertou "Parar": interrompe o provedor também.
        const abort = new AbortController()
        res.on('close', () => {
            if (!res.writableFinished) abort.abort()
        })

        // `flush` vem do middleware de compressão; sem ele o gzip seguraria os eventos.
        const flush = () => (res as any).flush?.()
        const send = (event: unknown) => {
            if (res.writableEnded || res.destroyed) return
            res.write(`data: ${JSON.stringify(event)}\n\n`)
            flush()
        }
        // Comentário SSE a cada 15 s: mantém a conexão viva enquanto o modelo pensa.
        const heartbeat = setInterval(() => {
            if (res.writableEnded || res.destroyed) return
            res.write(': ping\n\n')
            flush()
        }, HEARTBEAT_MS)

        try {
            await prepared.session.run(send, abort.signal)
        } finally {
            clearInterval(heartbeat)
            if (!res.writableEnded) res.end()
        }
    }
}
