import { injectable, inject } from 'tsyringe'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IFamilyAccessUseCase } from '../types/usecases/family-access.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'

@injectable()
export class FamilyAccessService implements IFamilyAccessUseCase {
    constructor(
        @inject(TOKENS.UserRepository)
        private userRepository: IUserRepository
    ) { }

    async canRead(requesterId: string, targetUserId: string): Promise<boolean> {
        if (requesterId === targetUserId) return true

        const [requester, target] = await Promise.all([
            this.userRepository.findById(requesterId),
            this.userRepository.findById(targetUserId),
        ])

        if (!requester || !target) return false
        return !!requester.familyId && requester.familyId === target.familyId
    }

    async canWrite(requesterId: string, targetUserId: string): Promise<boolean> {
        if (requesterId === targetUserId) return true

        const target = await this.userRepository.findById(targetUserId)
        if (!target || target.accountType !== 'COUPLE') return false

        const requester = await this.userRepository.findById(requesterId)
        if (!requester) return false

        return !!requester.familyId && requester.familyId === target.familyId
    }

    async assertCanRead(requesterId: string, targetUserId: string): Promise<void> {
        const allowed = await this.canRead(requesterId, targetUserId)
        if (!allowed) throw new AppError('Acesso negado', 403)
    }

    async assertCanWrite(requesterId: string, targetUserId: string): Promise<void> {
        const allowed = await this.canWrite(requesterId, targetUserId)
        if (!allowed) throw new AppError('Acesso negado', 403)
    }
}
