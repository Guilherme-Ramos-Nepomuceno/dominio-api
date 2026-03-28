import { container } from 'tsyringe'
import { TOKENS } from './constants'

import { AuthMiddleware } from '../middlewares/auth.middleware'

container.register(TOKENS.AuthMiddleware, { useClass: AuthMiddleware })
