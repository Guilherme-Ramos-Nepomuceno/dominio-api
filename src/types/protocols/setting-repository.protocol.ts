import { Prisma, Setting } from '@prisma/client'

export interface ISettingRepository {
    findByUserId(userId: string): Promise<Setting | null>
    upsert(userId: string, data: Partial<Prisma.SettingUncheckedCreateInput>): Promise<Setting>
}
