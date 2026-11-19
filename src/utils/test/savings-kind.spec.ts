import { describe, it, expect } from 'vitest'
import { normalizeSavingsKind } from '../savings-kind'
import { savingsSchema } from '../../validators/savings.validator'

describe('normalizeSavingsKind', () => {
    it('mantém os grupos novos', () => {
        expect(normalizeSavingsKind('SEGURANCA')).toBe('SEGURANCA')
        expect(normalizeSavingsKind('PLANEJADO')).toBe('PLANEJADO')
        expect(normalizeSavingsKind('FUTURO')).toBe('FUTURO')
        expect(normalizeSavingsKind('GUARDADO')).toBe('GUARDADO')
    })

    it('lê os tipos antigos como o grupo equivalente', () => {
        expect(normalizeSavingsKind('EMERGENCIA')).toBe('SEGURANCA')
        expect(normalizeSavingsKind('VIAGEM')).toBe('PLANEJADO')
        expect(normalizeSavingsKind('CURTO_PRAZO')).toBe('PLANEJADO')
        expect(normalizeSavingsKind('LONGO_PRAZO')).toBe('FUTURO')
        expect(normalizeSavingsKind('OUTRO')).toBe('GUARDADO')
    })

    it('valor vazio ou desconhecido cai em Guardado', () => {
        expect(normalizeSavingsKind(null)).toBe('GUARDADO')
        expect(normalizeSavingsKind(undefined)).toBe('GUARDADO')
        expect(normalizeSavingsKind('QUALQUER')).toBe('GUARDADO')
    })
})

describe('savingsSchema', () => {
    it('só o nome já basta (sem cartão nem meta)', () => {
        expect(savingsSchema.safeParse({ name: 'Viagem' }).success).toBe(true)
    })

    it('converte o tipo antigo enviado por um front antigo', () => {
        const parsed = savingsSchema.parse({ name: 'X', targetAmount: 100, cardId: 'c1', kind: 'EMERGENCIA' })
        expect(parsed.kind).toBe('SEGURANCA')
    })

    it('recusa grupo inexistente e meta negativa', () => {
        expect(savingsSchema.safeParse({ name: 'X', kind: 'NADA' }).success).toBe(false)
        expect(savingsSchema.safeParse({ name: 'X', targetAmount: -1 }).success).toBe(false)
    })
})
