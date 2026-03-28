import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ICardRepository } from '../types/protocols/card-repository.protocol'

@injectable()
export class CardRepository implements ICardRepository {
    async create(data: Prisma.CardUncheckedCreateInput) {
        return prisma.card.create({ data })
    }

    async findAll(userId: string) {
        return prisma.card.findMany({
            where: { userId },
            include: { savings: true },
            orderBy: { createdAt: 'desc' },
        })
    }

    async findById(id: string) {
        return prisma.card.findUnique({
            where: { id },
            include: { savings: true },
        })
    }

    async update(id: string, data: Prisma.CardUncheckedUpdateInput) {
        return prisma.card.update({ where: { id }, data })
    }

    async delete(id: string) {
        return prisma.card.delete({ where: { id } })
    }
}
