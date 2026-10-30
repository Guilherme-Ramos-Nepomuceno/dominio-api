import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { IProductEventRepository, EventProperties } from '../types/protocols/product-event-repository.protocol'
import { IEventUseCase } from '../types/usecases/event.usecase'

// Eventos de uso do produto (painel de admin). Gravar um evento nunca pode
// quebrar o fluxo principal — quem chama de dentro do backend (ex: falha no
// sync da Pluggy) usa `trackSafe`, que só loga se o banco recusar.
@injectable()
export class EventService implements IEventUseCase {
    constructor(
        @inject(TOKENS.ProductEventRepository)
        private productEventRepository: IProductEventRepository,
    ) { }

    async track(userId: string, name: string, properties?: EventProperties): Promise<void> {
        await this.productEventRepository.create(userId, name, properties)
    }

    async trackSafe(userId: string, name: string, properties?: EventProperties): Promise<void> {
        try {
            await this.track(userId, name, properties)
        } catch (error: any) {
            console.error(`[events] falha gravando "${name}":`, error?.message ?? error)
        }
    }
}
