// Preferências de notificação push (Setting.notificationPrefs). Nulo ou
// campo ausente = ligado: quem nunca mexeu recebe todos os avisos.
export interface NotificationPrefs {
    weekStart: boolean
    weekly80: boolean
    monthPlan: boolean
    // Lançamentos novos do banco esperando revisão (vindos do webhook da Pluggy).
    bankTransactions: boolean
    // Conexão com o banco caiu, sumiu ou a autorização está perto de vencer.
    bankConnection: boolean
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { weekStart: true, weekly80: true, monthPlan: true, bankTransactions: true, bankConnection: true }

export function normalizeNotificationPrefs(value: unknown): NotificationPrefs {
    const raw = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
    const pick = (key: keyof NotificationPrefs) => (typeof raw[key] === 'boolean' ? (raw[key] as boolean) : DEFAULT_NOTIFICATION_PREFS[key])
    return { weekStart: pick('weekStart'), weekly80: pick('weekly80'), monthPlan: pick('monthPlan'), bankTransactions: pick('bankTransactions'), bankConnection: pick('bankConnection') }
}
