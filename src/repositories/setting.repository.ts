import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { Prisma } from '@prisma/client'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'

@injectable()
export class SettingRepository implements ISettingRepository {
    async findByUserId(userId: string) {
        return prisma.setting.findUnique({ where: { userId } })
    }

    async upsert(userId: string, data: Partial<Prisma.SettingUncheckedCreateInput>) {
        return prisma.setting.upsert({
            where: { userId },
            create: { userId, ...data },
            update: data,
        })
    }
}
