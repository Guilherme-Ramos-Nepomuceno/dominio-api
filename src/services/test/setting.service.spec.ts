import { describe, it, expect, vi, beforeEach, Mocked } from 'vitest'
import { SettingService } from '../setting.service'
import { ISettingRepository } from '../../types/protocols/setting-repository.protocol'
import { Setting } from '@prisma/client'

const mockDate = new Date()

const mockSetting: Setting = {
    id: 'setting-1',
    userId: 'user-id',
    currency: 'BRL',
    spendingGoal: 0 as any,
    firstDayOfWeek: 0,
    categoryGoals: null,
    createdAt: mockDate,
    updatedAt: mockDate
}

describe('SettingService', () => {
    let mockSettingRepository: Mocked<ISettingRepository>
    let sut: SettingService

    beforeEach(() => {
        mockSettingRepository = {
            findByUserId: vi.fn(),
            upsert: vi.fn(),
        }

        sut = new SettingService(mockSettingRepository)
    })

    describe('get', () => {
        it('should return settings if they exist', async () => {
            mockSettingRepository.findByUserId.mockResolvedValueOnce(mockSetting)

            const result = await sut.get('user-id')

            expect(mockSettingRepository.findByUserId).toHaveBeenCalledWith('user-id')
            expect(result).toEqual(mockSetting)
        })

        it('should create and return default settings if they do not exist', async () => {
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)
            mockSettingRepository.upsert.mockResolvedValueOnce(mockSetting)

            const result = await sut.get('user-id')

            expect(mockSettingRepository.findByUserId).toHaveBeenCalledWith('user-id')
            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', {})
            expect(result).toEqual(mockSetting)
        })
    })

    describe('upsert', () => {
        it('should string upsert and return settings data', async () => {
            mockSettingRepository.upsert.mockResolvedValueOnce({ ...mockSetting, currency: 'USD' })
            const input = { currency: 'USD' }

            const result = await sut.upsert('user-id', input)

            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', input)
            expect(result.currency).toBe('USD')
        })
    })
})
