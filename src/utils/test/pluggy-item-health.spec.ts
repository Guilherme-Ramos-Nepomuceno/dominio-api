import { describe, it, expect } from 'vitest'
import { itemHealth, healthNotice, ITEM_DELETED_STATUS, BANK_CONNECTION_KIND, BANK_CONSENT_KIND } from '../pluggy-item-health'

const NOW = new Date('2026-11-14T15:00:00.000Z')
const daysFromNow = (days: number) => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000)

const healthy = {
    bankStatus: 'UPDATED',
    bankErrorCode: null,
    consentExpiresAt: daysFromNow(300),
    bankUpdatedAt: daysFromNow(-0.5),
}

describe('itemHealth', () => {
    it('item nunca conferido fica UNKNOWN, sem alarme', () => {
        expect(itemHealth({ bankStatus: null, bankErrorCode: null, consentExpiresAt: null, bankUpdatedAt: null }, NOW).state).toBe('UNKNOWN')
    })

    it('atualizado há pouco e com autorização longe de vencer está OK', () => {
        expect(itemHealth(healthy, NOW)).toEqual({ state: 'OK', reason: null, consentDaysLeft: 300 })
    })

    it('LOGIN_ERROR e espera de ação da pessoa pedem reconexão', () => {
        expect(itemHealth({ ...healthy, bankStatus: 'LOGIN_ERROR' }, NOW).state).toBe('RECONNECT')
        expect(itemHealth({ ...healthy, bankStatus: 'WAITING_USER_ACTION' }, NOW).state).toBe('RECONNECT')
    })

    it('explica autorização negada pelo código de erro', () => {
        const h = itemHealth({ ...healthy, bankStatus: 'LOGIN_ERROR', bankErrorCode: 'USER_AUTHORIZATION_NOT_GRANTED' }, NOW)
        expect(h.reason).toContain('autorização')
    })

    it('autorização vencida pede reconexão mesmo com status UPDATED', () => {
        const h = itemHealth({ ...healthy, consentExpiresAt: daysFromNow(-1) }, NOW)
        expect(h.state).toBe('RECONNECT')
        expect(h.reason).toBe('A autorização do banco venceu')
    })

    it('item apagado na Pluggy fica DELETED', () => {
        expect(itemHealth({ ...healthy, bankStatus: ITEM_DELETED_STATUS }, NOW).state).toBe('DELETED')
    })

    it('OUTDATED recente é soluço do banco: continua OK', () => {
        expect(itemHealth({ ...healthy, bankStatus: 'OUTDATED', bankUpdatedAt: daysFromNow(-1) }, NOW).state).toBe('OK')
    })

    it('mais de 3 dias sem o banco atualizar pede atenção, com a data', () => {
        const h = itemHealth({ ...healthy, bankStatus: 'OUTDATED', bankUpdatedAt: new Date('2026-11-08T15:00:00.000Z') }, NOW)
        expect(h.state).toBe('ATTENTION')
        expect(h.reason).toBe('O banco não atualiza desde 08/11')
    })
})

describe('healthNotice', () => {
    const item = { id: 'item-1', ...healthy }

    it('conexão saudável e longe de vencer não gera aviso', () => {
        expect(healthNotice(item, 'Nubank', NOW)).toBeNull()
    })

    it('reconexão gera aviso de conexão, com o nome do banco', () => {
        const notice = healthNotice({ ...item, bankStatus: 'LOGIN_ERROR' }, 'Nubank', NOW)!
        expect(notice.kind).toBe(BANK_CONNECTION_KIND)
        expect(notice.body).toContain('com Nubank')
        expect(notice.body).toContain('reconectar')
    })

    it('o lembrete de conexão quebrada repete no máximo uma vez por semana', () => {
        const broken = { ...item, bankStatus: 'LOGIN_ERROR' }
        const a = healthNotice(broken, null, NOW)!.periodKey
        const sameWeek = healthNotice(broken, null, new Date(NOW.getTime() + 60 * 60 * 1000))!.periodKey
        const nextWeek = healthNotice(broken, null, daysFromNow(8))!.periodKey
        expect(sameWeek).toBe(a)
        expect(nextWeek).not.toBe(a)
    })

    it('autorização vencendo avisa com 30 e de novo com 7 dias', () => {
        // Sem data de atualização: só a autorização está em jogo aqui.
        const expiring = { ...item, bankUpdatedAt: null, consentExpiresAt: daysFromNow(20) }
        const at20 = healthNotice(expiring, 'Inter', NOW)!
        const at5 = healthNotice(expiring, 'Inter', daysFromNow(15))!
        expect(at20.kind).toBe(BANK_CONSENT_KIND)
        expect(at20.body).toContain('vence em 20 dias')
        expect(at5.body).toContain('vence em 5 dias')
        expect(at5.periodKey).not.toBe(at20.periodKey)
        // Dentro do mesmo estágio, a chave não muda: não repete todo dia.
        expect(healthNotice(expiring, 'Inter', daysFromNow(1))!.periodKey).toBe(at20.periodKey)
    })

    it('sem nome de banco usa texto genérico', () => {
        expect(healthNotice({ ...item, bankStatus: ITEM_DELETED_STATUS }, null, NOW)!.body).toContain('com um dos seus bancos')
    })
})
