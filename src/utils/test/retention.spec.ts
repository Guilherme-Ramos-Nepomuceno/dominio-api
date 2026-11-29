import { describe, expect, it } from 'vitest'
import { retentionCutoffs } from '../retention'

describe('retentionCutoffs', () => {
    it('eventos de uso: 12 meses de calendário', () => {
        const { productEventsBefore } = retentionCutoffs(new Date('2026-11-29T10:00:00Z'))
        expect(productEventsBefore.toISOString()).toBe('2025-11-29T10:00:00.000Z')
    })

    it('avisos enviados: 90 dias', () => {
        const { notificationLogsBefore } = retentionCutoffs(new Date('2026-11-29T10:00:00Z'))
        expect(notificationLogsBefore.toISOString()).toBe('2026-08-31T10:00:00.000Z')
    })
})
