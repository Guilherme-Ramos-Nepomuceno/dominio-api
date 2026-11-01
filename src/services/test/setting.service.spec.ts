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
    monthStartDay: 1,
    notificationPrefs: null,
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
            expect(result).toEqual({ ...mockSetting, notificationPrefs: { weekStart: true, weekly80: true, monthPlan: true } })
        })

        it('should create and return default settings if they do not exist', async () => {
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)
            mockSettingRepository.upsert.mockResolvedValueOnce(mockSetting)

            const result = await sut.get('user-id')

            expect(mockSettingRepository.findByUserId).toHaveBeenCalledWith('user-id')
            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', {})
            expect(result).toEqual({ ...mockSetting, notificationPrefs: { weekStart: true, weekly80: true, monthPlan: true } })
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

        it('grava monthStartDay', async () => {
            mockSettingRepository.upsert.mockResolvedValueOnce({ ...mockSetting, monthStartDay: 5 })
            const result = await sut.upsert('user-id', { monthStartDay: 5 })
            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', { monthStartDay: 5 })
            expect(result.monthStartDay).toBe(5)
        })

        it('mescla notificationPrefs parcial com o que já está salvo', async () => {
            mockSettingRepository.findByUserId.mockResolvedValueOnce({ ...mockSetting, notificationPrefs: { weekStart: false } })
            mockSettingRepository.upsert.mockResolvedValueOnce({ ...mockSetting, notificationPrefs: { weekStart: false, weekly80: false, monthPlan: true } })

            const result = await sut.upsert('user-id', { notificationPrefs: { weekly80: false } })

            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', {
                notificationPrefs: { weekStart: false, weekly80: false, monthPlan: true },
            })
            expect(result.notificationPrefs).toEqual({ weekStart: false, weekly80: false, monthPlan: true })
        })
    })
})
