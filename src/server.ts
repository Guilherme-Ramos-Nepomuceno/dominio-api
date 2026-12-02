import 'reflect-metadata'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import { routes } from './routes'
import { requestTiming } from './middlewares/request-timing.middleware'
import { errorMiddleware } from './middlewares/error.middleware'
import { env } from './config/env'
import { container } from './containers'
import { TOKENS } from './containers/constants'
import { INotificationUseCase } from './types/usecases/push.usecase'
import { IRetentionUseCase } from './types/usecases/retention.usecase'
import { startNotificationsScheduler } from './jobs/notifications-scheduler'
import { createMcpRouter } from './mcp/router'

const app = express()

app.set('trust proxy', env.TRUST_PROXY)

app.use(requestTiming())
app.use(helmet())
// gzip nas respostas (listas de transações em JSON encolhem bastante).
app.use(compression())
// MCP e o OAuth dele antes do CORS do app: são chamados por clientes de fora
// (Claude, ChatGPT...) e o SDK já cuida do CORS dessas rotas.
app.use(createMcpRouter())
app.use(cors({ origin: env.CORS_ORIGINS }))
app.use(express.json())

app.use(routes)

app.use(errorMiddleware)

const PORT = env.PORT || 3333

app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`)

    if (env.NOTIFICATIONS_JOB_ENABLED) {
        const notificationService = container.resolve<INotificationUseCase>(TOKENS.NotificationService)
        const retentionService = container.resolve<IRetentionUseCase>(TOKENS.RetentionService)
        startNotificationsScheduler({
            run: async () => {
                // Faxina da retenção (PRD-002, 5.8) antes dos avisos. Nunca lança.
                await retentionService.runSafe()
                return notificationService.run()
            },
        })
    }
})
