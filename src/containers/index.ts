import { container } from 'tsyringe'

// Registrations must be imported in order: repositories -> services -> controllers -> middlewares
import './repositories.container'
import './services.container'
import './controllers.container'
import './middlewares.container'
import './adapters.container'

export { container }
