import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { AuthMiddleware } from '../middlewares/auth.middleware'
import { AdminMiddleware } from '../middlewares/admin.middleware'

container.register(TOKENS.AuthMiddleware, { useClass: AuthMiddleware })
container.register(TOKENS.AdminMiddleware, { useClass: AdminMiddleware })
