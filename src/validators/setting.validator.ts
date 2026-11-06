import { z } from 'zod'

export const updateSettingSchema = z.object({
    currency: z.string().optional(),
    language: z.string().optional(),
    theme: z.string().optional(),
    spendingGoal: z.number().min(0).optional(),
    firstDayOfWeek: z.number().int().min(0).max(6).optional(),
    // Dia em que o "mês" financeiro começa (em mês curto vale o último dia).
    monthStartDay: z.number().int().min(1).max(31).optional(),
    // Sobra/excesso da semana: ajusta as próximas semanas (MONTH) ou fica nela (WEEK).
    weekCarryOver: z.enum(['MONTH', 'WEEK']).optional(),
    // Pluggy sem revisão: o que chega entra direto (ver utils/direct-sync.ts).
    pluggyDirectSync: z.boolean().optional(),
    // Parcial: só os avisos informados mudam (o resto mantém o valor salvo).
    notificationPrefs: z.object({
        weekStart: z.boolean().optional(),
        weekly80: z.boolean().optional(),
        monthPlan: z.boolean().optional(),
    }).optional(),
    categoryGoals: z.array(z.object({
        categoryId: z.string().min(1),
        percentage: z.number().min(0).max(100),
    })).optional(),
})
