import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SettingRepository } from '../setting.repository'
import { prisma } from '../../config/prisma'

vi.mock('../../config/prisma', () => ({
    prisma: {
        setting: {
            findUnique: vi.fn(),
            upsert: vi.fn(),
        }
    }
}))

describe('SettingRepository', () => {
    let sut: SettingRepository

    beforeEach(() => {
        sut = new SettingRepository()
        vi.clearAllMocks()
    })

    describe('findByUserId', () => {
        it('should call prisma.setting.findUnique with correct userId', async () => {
            const mockSetting = { id: 'setting-1', userId: 'user-id' }

            vi.mocked(prisma.setting.findUnique).mockResolvedValueOnce(mockSetting as any)

            const result = await sut.findByUserId('user-id')

            expect(prisma.setting.findUnique).toHaveBeenCalledWith({ where: { userId: 'user-id' } })
            expect(result).toEqual(mockSetting)
        })
    })

    describe('upsert', () => {
        it('should call prisma.setting.upsert with correct data', async () => {
            const data = { currency: 'USD' }
            const mockSetting = { id: 'setting-1', userId: 'user-id', ...data }

            vi.mocked(prisma.setting.upsert).mockResolvedValueOnce(mockSetting as any)

            const result = await sut.upsert('user-id', data)

            expect(prisma.setting.upsert).toHaveBeenCalledWith({
                where: { userId: 'user-id' },
                create: { userId: 'user-id', ...data },
                update: data,
            })
            expect(result).toEqual(mockSetting)
        })
    })
})
