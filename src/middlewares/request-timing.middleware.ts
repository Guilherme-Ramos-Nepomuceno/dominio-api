import { Request, Response, NextFunction } from 'express'

// Loga quanto cada requisição levou (aparece nos logs do Render). Serve pra
// achar a tela lenta de verdade antes de otimizar no escuro. Loga o padrão da
// rota (`/family/invites/:token/accept`), não o caminho preenchido: assim nem o
// token do convite nem ids entram no log. Sem query string nem corpo.
// `/health` fica de fora: o monitor externo chama o tempo todo e só polui.
export function requestTiming(log: (message: string) => void = (m) => console.log(m)) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (req.path.startsWith('/health')) return next()

        const start = process.hrtime.bigint()
        res.on('finish', () => {
            const ms = Number(process.hrtime.bigint() - start) / 1e6
            log(`[req] ${req.method} ${routePattern(req)} ${res.statusCode} ${Math.round(ms)}ms`)
        })
        next()
    }
}

// Rota que não casou com nenhuma (404) não tem padrão: aí vai o caminho cru.
function routePattern(req: Request): string {
    const pattern = req.route?.path
    return typeof pattern === 'string' ? `${req.baseUrl ?? ''}${pattern}` : req.path
}
