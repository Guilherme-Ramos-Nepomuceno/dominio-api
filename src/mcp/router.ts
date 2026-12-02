import express, { Request, Router } from 'express'
import rateLimit from 'express-rate-limit'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { getOAuthProtectedResourceMetadataUrl, mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js'
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'
import { container } from '../containers'
import { TOKENS } from '../containers/constants'
import { env } from '../config/env'
import { AssistantToolbox } from '../assistant/toolbox'
import { McpAccessService, McpAuthExtra } from '../services/mcp-access.service'
import { buildMcpServer } from './mcp-server'
import { SUPPORTED_SCOPES } from './tokens'

// Servidor MCP remoto do Domínio (transporte Streamable HTTP, sem sessão) e o
// servidor OAuth que os clientes usam para pedir acesso (registro dinâmico,
// PKCE, tokens; tudo do SDK do MCP, com o McpAccessService por baixo).
//
// Montado antes do CORS do app: os endpoints OAuth e o /mcp são chamados por
// clientes de fora (o SDK já põe o CORS deles).

// 120 chamadas por minuto por acesso: folgado para um agente, corta abuso.
const mcpRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => `mcp:${(req.auth?.extra as McpAuthExtra | undefined)?.tokenId ?? req.ip}`,
    message: { jsonrpc: '2.0', error: { code: -32000, message: 'Muitas chamadas seguidas. Espere um pouco.' }, id: null },
})

export function createMcpRouter(): Router {
    const router = Router()
    if (!McpAccessService.isEnabled()) return router

    const access = container.resolve<McpAccessService>(TOKENS.McpAccessService)
    const toolbox = container.resolve<AssistantToolbox>(TOKENS.AssistantToolbox)
    const provider = access.oauthProvider()
    const serverUrl = new URL('/mcp', env.API_PUBLIC_URL)

    router.use(
        mcpAuthRouter({
            provider,
            issuerUrl: new URL(env.API_PUBLIC_URL!),
            resourceServerUrl: serverUrl,
            scopesSupported: SUPPORTED_SCOPES,
            resourceName: 'Domínio',
            serviceDocumentationUrl: new URL('/privacidade', env.APP_PUBLIC_URL),
        }),
    )

    const bearer = requireBearerAuth({ verifier: provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(serverUrl) })

    router.post('/mcp', bearer, mcpRateLimit, express.json({ limit: '1mb' }), async (req, res) => {
        const auth = req.auth!
        const extra = auth.extra as unknown as McpAuthExtra
        try {
            const ctx = await toolbox.context(extra.accountId, extra.ownerId)
            const server = buildMcpServer(toolbox, ctx, auth.scopes)
            const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
            res.on('close', () => {
                void transport.close()
                void server.close()
            })
            await server.connect(transport)
            await transport.handleRequest(req, res, req.body)
        } catch (error) {
            console.error('[mcp] falha na requisição', error)
            if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Erro interno' }, id: null })
        }
    })

    // Sem sessão: não há stream de notificações (GET) nem sessão para encerrar (DELETE).
    const notAllowed = (_req: Request, res: express.Response) => {
        res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Método não permitido' }, id: null })
    }
    router.get('/mcp', notAllowed)
    router.delete('/mcp', notAllowed)

    return router
}
