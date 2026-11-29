import { AuthResponse } from './auth.usecase'

export interface IDemoUseCase {
    // Cria o casal fictício e devolve a sessão da Ana (vale 24 h).
    start(now?: Date): Promise<AuthResponse>
}
