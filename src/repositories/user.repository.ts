import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { leaveFamilyInTx } from './family.repository'

@injectable()
export class UserRepository implements IUserRepository {
    async create(data: Prisma.UserCreateInput) {
        return prisma.user.create({ data })
    }

    async findByEmail(email: string) {
        // Sem diferenciar maiúsculas: contas antigas podem ter sido gravadas
        // antes da normalização do e-mail (ver emailSchema).
        return prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } } })
    }

    async findById(id: string) {
        return prisma.user.findUnique({ where: { id } })
    }

    async update(id: string, data: Prisma.UserUpdateInput) {
        return prisma.user.update({ where: { id }, data })
    }

    // Exclusão da conta pela própria pessoa: sai do casal e some, tudo ou
    // nada. O resto dos dados vai junto pelo cascade do schema (provado em
    // src/test/integration/account-deletion.int.spec.ts).
    async deleteAccount(id: string) {
        await prisma.$transaction(async (tx) => {
            await leaveFamilyInTx(tx, id)
            await tx.user.delete({ where: { id } })
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    }
}
