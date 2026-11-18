import { Request, Response, NextFunction } from 'express'

// Loga quanto cada requisição levou (aparece nos logs do Render). Serve pra
// achar a tela lenta de verdade antes de otimizar no escuro. Só o caminho, sem
// query string nem corpo — nada de dado do usuário no log.
// `/health` fica de fora: o monitor externo chama o tempo todo e só polui.
export function requestTiming(log: (message: string) => void = (m) => console.log(m)) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (req.path.startsWith('/health')) return next()

        const start = process.hrtime.bigint()
        res.on('finish', () => {
            const ms = Number(process.hrtime.bigint() - start) / 1e6
            log(`[req] ${req.method} ${req.path} ${res.statusCode} ${Math.round(ms)}ms`)
        })
        next()
    }
}
