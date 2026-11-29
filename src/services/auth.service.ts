import { injectable, inject } from 'tsyringe'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { authConfig } from '../config/auth'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { ICategoryRepository } from '../types/protocols/category-repository.protocol'
import { ICategoryGroupUseCase } from '../types/usecases/category-group.usecase'
import { DEFAULT_CATEGORIES } from '../utils/default-categories'
import { IAuthUseCase, AuthResponse } from '../types/usecases/auth.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { TERMS_VERSION } from '../config/terms'

@injectable()
export class AuthService implements IAuthUseCase {
    constructor(
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.CategoryRepository)
        private categoryRepository: ICategoryRepository,
        @inject(TOKENS.CategoryGroupService)
        private categoryGroupService: ICategoryGroupUseCase,
    ) { }

    async register(email: string, password: string, name?: string): Promise<AuthResponse> {
        const existingUser = await this.userRepository.findByEmail(email)
        if (existingUser) {
            throw new AppError('E-mail já cadastrado', 409)
        }

        const passwordHash = await bcrypt.hash(password, 10)

        // O validator só deixa chegar aqui com o aceite marcado (PRD-002, 5.3).
        const user = await this.userRepository.create({
            email,
            passwordHash,
            name,
            termsVersion: TERMS_VERSION,
            termsAcceptedAt: new Date(),
        })

        // Carteira "Dinheiro" default, criada uma única vez aqui (registro só
        // acontece uma vez por usuário) — antes isso era feito sob demanda pelo
        // frontend na primeira vez que a lista de cartões vinha vazia, o que
        // duplicava a carteira quando duas abas/telas disputavam a mesma corrida.
        await this.cardRepository.create({
            userId: user.id,
            name: 'Dinheiro',
            bankName: 'cash',
            lastDigits: '0000',
            hasCredit: false,
            hasDebit: true,
            kind: 'CHECKING',
            color: '#22c55e',
        })

        // Categorias padrão já nos 4 grupos do plano: o primeiro plano (e o
        // guiado de Planejar) precisa de categoria em cada grupo.
        for (const category of DEFAULT_CATEGORIES) {
            await this.categoryRepository.create({ ...category, userId: user.id })
        }
        await this.categoryGroupService.ensureDefaultGroups(user.id)

        return this.authResponse(user)
    }

    async login(email: string, password: string): Promise<AuthResponse> {
        const user = await this.userRepository.findByEmail(email)
        if (!user) {
            throw new AppError('Credenciais inválidas', 401)
        }

        const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
        if (!isPasswordValid) {
            throw new AppError('Credenciais inválidas', 401)
        }

        return this.authResponse(user)
    }

    validateToken(token: string): { userId: string; tokenVersion: number } {
        try {
            const decoded = jwt.verify(token, authConfig.secret) as { sub: string; tv?: number }
            return { userId: decoded.sub, tokenVersion: typeof decoded.tv === 'number' ? decoded.tv : 0 }
        } catch {
            throw new AppError('Token inválido ou expirado', 401)
        }
    }

    async revokeSessions(userId: string): Promise<void> {
        await this.userRepository.update(userId, { tokenVersion: { increment: 1 } })
    }

    private authResponse(user: { id: string; email: string; name: string | null; termsVersion: string | null; tokenVersion: number }): AuthResponse {
        return {
            user: { id: user.id, email: user.email, name: user.name, termsVersion: user.termsVersion },
            token: this.generateToken(user.id, user.tokenVersion),
        }
    }

    private generateToken(userId: string, tokenVersion: number): string {
        return jwt.sign({ sub: userId, tv: tokenVersion }, authConfig.secret, {
            expiresIn: authConfig.expiresIn,
        } as any)
    }
}
