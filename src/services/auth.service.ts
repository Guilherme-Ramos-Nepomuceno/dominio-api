import { injectable, inject } from 'tsyringe'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { authConfig } from '../config/auth'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IAuthUseCase, AuthResponse } from '../types/usecases/auth.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'

@injectable()
export class AuthService implements IAuthUseCase {
    constructor(
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository
    ) { }

    async register(email: string, password: string, name?: string): Promise<AuthResponse> {
        const existingUser = await this.userRepository.findByEmail(email)
        if (existingUser) {
            throw new AppError('E-mail já cadastrado', 409)
        }

        const passwordHash = await bcrypt.hash(password, 10)

        const user = await this.userRepository.create({
            email,
            passwordHash,
            name,
        })

        const token = this.generateToken(user.id)

        return {
            user: { id: user.id, email: user.email, name: user.name },
            token,
        }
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

        const token = this.generateToken(user.id)

        return {
            user: { id: user.id, email: user.email, name: user.name },
            token,
        }
    }

    validateToken(token: string): { userId: string } {
        try {
            const decoded = jwt.verify(token, authConfig.secret) as { sub: string }
            return { userId: decoded.sub }
        } catch {
            throw new AppError('Token inválido ou expirado', 401)
        }
    }

    private generateToken(userId: string): string {
        return jwt.sign({ sub: userId }, authConfig.secret, {
            expiresIn: authConfig.expiresIn,
        } as any)
    }
}
