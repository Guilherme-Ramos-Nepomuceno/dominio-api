import { describe, it, expect } from 'vitest'
import {
    getPlanPeriod,
    getPeriodKeyForDate,
    todayInSaoPaulo,
    daysInclusive,
    toISODate,
    parseISODate,
    normalizeMonthStartDay,
} from '../plan-period'

describe('getPlanPeriod', () => {
    it('com início no dia 1 é exatamente o mês calendário de sempre (mesmas datas-limite)', () => {
        const { start, end } = getPlanPeriod(2026, 3, 1)
        expect(start).toEqual(new Date(2026, 2, 1))
        expect(end).toEqual(new Date(2026, 3, 0, 23, 59, 59, 999))
    })

    it('sem monthStartDay informado usa o dia 1', () => {
        expect(getPlanPeriod(2026, 2)).toEqual(getPlanPeriod(2026, 2, 1))
    })

    it('início no dia 5: mês 11/2026 = 05/11 a 04/12', () => {
        const { start, end } = getPlanPeriod(2026, 11, 5)
        expect(toISODate(start)).toBe('2026-11-05')
        expect(toISODate(end)).toBe('2026-12-04')
        expect(end.getHours()).toBe(23)
    })

    it('virada de ano: dezembro com início no dia 5 termina em 04/01 do ano seguinte', () => {
        const { start, end } = getPlanPeriod(2026, 12, 5)
        expect(toISODate(start)).toBe('2026-12-05')
        expect(toISODate(end)).toBe('2027-01-04')
    })

    it('mês curto: início no dia 31 vale o último dia de fevereiro', () => {
        const jan = getPlanPeriod(2026, 1, 31)
        const feb = getPlanPeriod(2026, 2, 31)
        const mar = getPlanPeriod(2026, 3, 31)
        expect(toISODate(jan.start)).toBe('2026-01-31')
        expect(toISODate(jan.end)).toBe('2026-02-27')
        expect(toISODate(feb.start)).toBe('2026-02-28')
        expect(toISODate(feb.end)).toBe('2026-03-30')
        expect(toISODate(mar.start)).toBe('2026-03-31')
    })

    it('ano bissexto: início no dia 30 em fevereiro de 2028 vale o dia 29', () => {
        expect(toISODate(getPlanPeriod(2028, 2, 30).start)).toBe('2028-02-29')
        expect(toISODate(getPlanPeriod(2028, 1, 30).end)).toBe('2028-02-28')
    })

    it('períodos consecutivos não têm buraco nem sobreposição', () => {
        for (const startDay of [1, 5, 15, 28, 29, 30, 31]) {
            for (let month = 1; month <= 12; month++) {
                const current = getPlanPeriod(2026, month, startDay)
                const next = month === 12 ? getPlanPeriod(2027, 1, startDay) : getPlanPeriod(2026, month + 1, startDay)
                expect(next.start.getTime() - current.end.getTime()).toBe(1)
            }
        }
    })

    it('normaliza dia fora do intervalo', () => {
        expect(normalizeMonthStartDay(0)).toBe(1)
        expect(normalizeMonthStartDay(40)).toBe(31)
        expect(normalizeMonthStartDay(null)).toBe(1)
    })
})

describe('getPeriodKeyForDate', () => {
    it('data antes do dia de início cai no período do mês anterior', () => {
        expect(getPeriodKeyForDate(new Date(2026, 10, 4), 5)).toEqual({ year: 2026, month: 10 })
        expect(getPeriodKeyForDate(new Date(2026, 10, 5), 5)).toEqual({ year: 2026, month: 11 })
    })

    it('virada de ano: 03/01 com início no dia 5 é o período de dezembro', () => {
        expect(getPeriodKeyForDate(new Date(2027, 0, 3), 5)).toEqual({ year: 2026, month: 12 })
    })

    it('início no dia 1 = mês calendário', () => {
        expect(getPeriodKeyForDate(new Date(2026, 10, 1), 1)).toEqual({ year: 2026, month: 11 })
    })
})

describe('datas auxiliares', () => {
    it('todayInSaoPaulo usa o fuso do Brasil (02:00 UTC ainda é o dia anterior em SP)', () => {
        const today = todayInSaoPaulo(new Date('2026-11-02T02:00:00Z'))
        expect(toISODate(today)).toBe('2026-11-01')
    })

    it('daysInclusive conta os dois extremos', () => {
        expect(daysInclusive(new Date(2026, 10, 1), new Date(2026, 10, 30, 23, 59))).toBe(30)
        expect(daysInclusive(new Date(2026, 10, 5), new Date(2026, 10, 5))).toBe(1)
    })

    it('parseISODate valida o formato e o dia', () => {
        expect(toISODate(parseISODate('2026-11-05')!)).toBe('2026-11-05')
        expect(parseISODate('2026-02-30')).toBeNull()
        expect(parseISODate('05/11/2026')).toBeNull()
    })
})
