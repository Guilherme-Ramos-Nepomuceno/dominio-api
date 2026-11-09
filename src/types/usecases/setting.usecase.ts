import { GuidePatch, GuideState } from '../../utils/guide-state'
import { Setting } from '@prisma/client'

export interface CategoryGoalDTO {
    categoryId: string
    percentage: number
}

export interface UpdateSettingDTO {
    currency?: string
    language?: string
    theme?: string
    spendingGoal?: number
    firstDayOfWeek?: number
    monthStartDay?: number
    weekCarryOver?: 'MONTH' | 'WEEK'
    pluggyDirectSync?: boolean
    notificationPrefs?: { weekStart?: boolean; weekly80?: boolean; monthPlan?: boolean }
    categoryGoals?: CategoryGoalDTO[]
}

export interface ISettingUseCase {
    // baseUserId = quem fez login; notificationPrefs são lidas/gravadas nele.
    get(userId: string, baseUserId?: string): Promise<Setting>
    upsert(userId: string, data: UpdateSettingDTO, baseUserId?: string): Promise<Setting>
    // Guiado: sempre da pessoa que fez login (baseUserId).
    getGuide(baseUserId: string): Promise<GuideState>
    updateGuide(baseUserId: string, patch: GuidePatch): Promise<GuideState>
}
