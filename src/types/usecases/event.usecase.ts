import { EventProperties } from '../protocols/product-event-repository.protocol'

export interface IEventUseCase {
    track(userId: string, name: string, properties?: EventProperties): Promise<void>
    // Mesmo que `track`, mas nunca lança — pra registrar evento de dentro de
    // outro fluxo sem arriscar quebrá-lo.
    trackSafe(userId: string, name: string, properties?: EventProperties): Promise<void>
}
