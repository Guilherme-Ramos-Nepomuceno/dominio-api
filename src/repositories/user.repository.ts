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
        return prisma.user.findUnique({ where: { email } })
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
