// Retenção (PRD-002, seção 5.8, e Política de privacidade, "Por quanto
// tempo"): o que é só histórico de uso não fica para sempre. Mudou um prazo
// aqui? Mude o texto da política no front (app/privacidade) junto.
export const PRODUCT_EVENT_RETENTION_MONTHS = 12
export const NOTIFICATION_LOG_RETENTION_DAYS = 90

const DAY_MS = 24 * 60 * 60 * 1000

export interface RetentionCutoffs {
    productEventsBefore: Date
    notificationLogsBefore: Date
}

// Instantes antes dos quais o registro é apagado. Meses de calendário (um
// evento de 29/11/2025 vale até 29/11/2026), em UTC.
export function retentionCutoffs(now: Date): RetentionCutoffs {
    const events = new Date(now.getTime())
    events.setUTCMonth(events.getUTCMonth() - PRODUCT_EVENT_RETENTION_MONTHS)
    return {
        productEventsBefore: events,
        notificationLogsBefore: new Date(now.getTime() - NOTIFICATION_LOG_RETENTION_DAYS * DAY_MS),
    }
}
