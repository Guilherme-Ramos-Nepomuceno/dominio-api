import { NextFunction, Request, Response } from 'express'

export const DEMO_BLOCKED_MESSAGE = 'No demo, isso fica desligado. Crie sua conta para usar.'

// Depois de `auth`: bloqueia na API (não só no front) o que não faz sentido
// numa conta fictícia: banco, push, convite, importação e dados da conta
// (PRD-002, 5.9).
export function noDemo(req: Request, res: Response, next: NextFunction): void {
    if ((req as any).isDemo) {
        res.status(403).json({ error: DEMO_BLOCKED_MESSAGE })
        return
    }
    next()
}
