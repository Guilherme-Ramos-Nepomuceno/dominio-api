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
    notificationPrefs?: { weekStart?: boolean; weekly80?: boolean; monthPlan?: boolean }
    categoryGoals?: CategoryGoalDTO[]
}

export interface ISettingUseCase {
    get(userId: string): Promise<Setting>
    upsert(userId: string, data: UpdateSettingDTO): Promise<Setting>
}
