import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { IUserRepository } from '../types/protocols/user-repository.protocol'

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

    async delete(id: string) {
        return prisma.user.delete({ where: { id } })
    }
}
