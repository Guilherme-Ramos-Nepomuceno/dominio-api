// Preferências de notificação push (Setting.notificationPrefs). Nulo ou
// campo ausente = ligado: quem nunca mexeu recebe os três avisos.
export interface NotificationPrefs {
    weekStart: boolean
    weekly80: boolean
    monthPlan: boolean
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { weekStart: true, weekly80: true, monthPlan: true }

export function normalizeNotificationPrefs(value: unknown): NotificationPrefs {
    const raw = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
    const pick = (key: keyof NotificationPrefs) => (typeof raw[key] === 'boolean' ? (raw[key] as boolean) : DEFAULT_NOTIFICATION_PREFS[key])
    return { weekStart: pick('weekStart'), weekly80: pick('weekly80'), monthPlan: pick('monthPlan') }
}
