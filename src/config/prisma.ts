import { PrismaClient } from '@prisma/client'

// Consulta acima disso vai pro log como `[slow-query]` (ajustável por
// SLOW_QUERY_MS). Loga só o SQL com placeholders ($1, $2…), nunca os
// parâmetros — que podem ter dado do usuário.
const parsedSlowMs = Number(process.env.SLOW_QUERY_MS)
const SLOW_QUERY_MS = process.env.SLOW_QUERY_MS && Number.isFinite(parsedSlowMs) ? parsedSlowMs : 200

export const prisma = new PrismaClient({
    log: [{ emit: 'event', level: 'query' }],
})

prisma.$on('query', (event) => {
    if (event.duration < SLOW_QUERY_MS) return
    console.warn(`[slow-query] ${event.duration}ms ${event.query.slice(0, 300)}`)
})
