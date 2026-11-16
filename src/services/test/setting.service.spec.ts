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
            expect(result).toEqual({ ...mockSetting, notificationPrefs: { weekStart: true, weekly80: true, monthPlan: true, bankTransactions: true, bankConnection: true } })
        })

        it('should create and return default settings if they do not exist', async () => {
            mockSettingRepository.findByUserId.mockResolvedValueOnce(null)
            mockSettingRepository.upsert.mockResolvedValueOnce(mockSetting)

            const result = await sut.get('user-id')

            expect(mockSettingRepository.findByUserId).toHaveBeenCalledWith('user-id')
            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', {})
            expect(result).toEqual({ ...mockSetting, notificationPrefs: { weekStart: true, weekly80: true, monthPlan: true, bankTransactions: true, bankConnection: true } })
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

        it('na conta do casal, notificationPrefs ficam no Setting da pessoa (baseUserId)', async () => {
            mockSettingRepository.findByUserId.mockImplementation(async (id: string) =>
                id === 'person-id' ? ({ ...mockSetting, userId: 'person-id', notificationPrefs: { monthPlan: false } } as any) : null,
            )
            mockSettingRepository.upsert.mockImplementation(async (id: string, data: any) => ({ ...mockSetting, userId: id, ...data }))

            const result = await sut.upsert('couple-id', { monthStartDay: 5, notificationPrefs: { weekly80: false } }, 'person-id')

            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('person-id', {
                notificationPrefs: { weekStart: true, weekly80: false, monthPlan: false, bankTransactions: true, bankConnection: true },
            })
            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('couple-id', { monthStartDay: 5 })
            expect(result.monthStartDay).toBe(5)
            expect(result.notificationPrefs).toEqual({ weekStart: true, weekly80: true, monthPlan: false, bankTransactions: true, bankConnection: true })
        })

        it('GET na conta do casal devolve as preferências da pessoa', async () => {
            mockSettingRepository.findByUserId.mockImplementation(async (id: string) =>
                id === 'person-id'
                    ? ({ ...mockSetting, userId: 'person-id', notificationPrefs: { weekStart: false } } as any)
                    : ({ ...mockSetting, userId: 'couple-id', notificationPrefs: null } as any),
            )
            const result = await sut.get('couple-id', 'person-id')
            expect(result.userId).toBe('couple-id')
            expect(result.notificationPrefs).toEqual({ weekStart: false, weekly80: true, monthPlan: true, bankTransactions: true, bankConnection: true })
        })

        it('mescla notificationPrefs parcial com o que já está salvo', async () => {
            mockSettingRepository.findByUserId.mockResolvedValueOnce({ ...mockSetting, notificationPrefs: { weekStart: false } })
            mockSettingRepository.upsert.mockResolvedValueOnce({ ...mockSetting, notificationPrefs: { weekStart: false, weekly80: false, monthPlan: true } })

            const result = await sut.upsert('user-id', { notificationPrefs: { weekly80: false } })

            expect(mockSettingRepository.upsert).toHaveBeenCalledWith('user-id', {
                notificationPrefs: { weekStart: false, weekly80: false, monthPlan: true, bankTransactions: true, bankConnection: true },
            })
            expect(result.notificationPrefs).toEqual({ weekStart: false, weekly80: false, monthPlan: true, bankTransactions: true, bankConnection: true })
        })
    })
})
