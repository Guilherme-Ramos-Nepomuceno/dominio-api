import 'reflect-metadata'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { routes } from './routes'
import { errorMiddleware } from './middlewares/error.middleware'
import { env } from './config/env'
import { container } from './containers'
import { TOKENS } from './containers/constants'
import { INotificationUseCase } from './types/usecases/push.usecase'
import { startNotificationsScheduler } from './jobs/notifications-scheduler'

const app = express()

app.set('trust proxy', env.TRUST_PROXY)

app.use(helmet())
app.use(cors({ origin: env.CORS_ORIGINS }))
app.use(express.json())

app.use(routes)

app.use(errorMiddleware)

const PORT = env.PORT || 3333

app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`)

    if (env.NOTIFICATIONS_JOB_ENABLED) {
        const notificationService = container.resolve<INotificationUseCase>(TOKENS.NotificationService)
        startNotificationsScheduler({ run: () => notificationService.run() })
    }
})
