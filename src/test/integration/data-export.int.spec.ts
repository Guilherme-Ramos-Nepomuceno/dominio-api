import { afterAll, describe, expect, it } from 'vitest'
import { Prisma } from '@prisma/client'
import { prisma } from '../../config/prisma'
import { DataExportRepository } from '../../repositories/data-export.repository'
import { UserRepository } from '../../repositories/user.repository'
import { DataExportService } from '../../services/data-export.service'
import { createUser, seedCouple, seedFullAccount } from './account-fixture'

afterAll(async () => {
    await prisma.$disconnect()
})

const service = new DataExportService(new DataExportRepository())
const users = new UserRepository()

// Todo model do schema com userId, e onde ele entra na exportação. Um model
// novo com userId quebra este teste até alguém decidir se ele vai para o
// arquivo (e para a política de privacidade). Lê o schema desta branch, não o
// banco de teste (que pode ter sido migrado por outra branch).
const EXPORTED_USER_TABLES: Record<string, string> = {
    Setting: 'configuracoes',
    Card: 'cartoesEContas',
    Category: 'categorias',
    CategoryGroup: 'gruposDoPlano',
    Transaction: 'lancamentos',
    Goal: 'objetivos',
    SavingsGoal: 'reservas',
    SavingsAdjustment: 'avisosDasReservas',
    MonthPlan: 'planosDoMes',
    Wish: 'desejos',
    WeekLeftoverSave: 'sobrasDaSemana',
    CategoryRule: 'regrasDeCategoria',
    PluggyCategoryMap: 'categoriasDaPluggy',
    PluggyIgnoredTransaction: 'lancamentosDoBancoDescartados',
    PluggyConnection: 'banco',
    PushSubscription: 'notificacoes.aparelhos',
    NotificationLog: 'notificacoes.enviadas',
    ProductEvent: 'eventosDeUso',
    AiConnection: 'assistente.conexao',
}

describe('exportação dos dados (banco real)', () => {
    it('todo model com userId tem lugar na exportação', () => {
        const models = Prisma.dmmf.datamodel.models
            .filter((m) => m.fields.some((f) => f.name === 'userId'))
            .map((m) => m.name)
        expect(models.sort()).toEqual(Object.keys(EXPORTED_USER_TABLES).sort())
    })

    it('traz tudo da conta e nenhum segredo', async () => {
        const user = await createUser(prisma)
        await seedFullAccount(prisma, user.id)

        const doc = await service.export(user.id, new Date('2026-11-29T12:00:00Z')) as any
        const json = JSON.stringify(doc)

        expect(doc.formato).toBe('dominio-export')
        expect(doc.geradoEm).toBe('2026-11-29T12:00:00.000Z')
        expect(doc.conta.email).toBe(user.email)
        expect(doc.lancamentos).toHaveLength(4)
        expect(doc.lancamentos[0].amount).toBeTypeOf('number')
        expect(doc.cartoesEContas[0].invoices).toHaveLength(1)
        expect(doc.objetivos[0].allocations).toHaveLength(1)
        expect(doc.planosDoMes[0].categories).toHaveLength(1)
        expect(doc.banco.itens[0].accountMappings[0].pendingTransactions).toHaveLength(1)
        expect(doc.banco.itens[0].investments).toHaveLength(1)
        expect(doc.notificacoes.aparelhos).toEqual([expect.objectContaining({ userAgent: 'Navegador de teste' })])
        expect(doc.assistente.conexao).toMatchObject({ provider: 'ANTHROPIC', model: 'claude-opus-5-5', keyHint: 'a1b2' })
        expect(doc.assistente.conversas).toHaveLength(1)
        expect(doc.assistente.conversas[0].transcript[0].text).toBe('Quanto gastei com mercado?')
        expect(doc.assistente.conversas[0].actions).toEqual([expect.objectContaining({ summary: 'Registrar 10', status: 'PENDING' })])
        expect(doc.assistente.appsConectados).toEqual([expect.objectContaining({ name: 'Claude', kind: 'OAUTH', scopes: ['dominio:read'] })])
        expect(json).not.toContain('SEGREDO-')
        expect(json).not.toMatch(/passwordHash|Ciphertext|webhookSecretHash|p256dh|TokenHash/)

        await users.deleteAccount(user.id)
    })

    it('a conta do casal sai sem o e-mail interno e com os acertos', async () => {
        const { a, b, couple } = await seedCouple(prisma)

        const doc = await service.export(couple.id) as any

        expect(doc.conta.tipo).toBe('COUPLE')
        expect(doc.conta.email).toBeNull()
        expect(doc.casal.acertos).toHaveLength(1)
        expect(doc.lancamentos).toHaveLength(4)
        expect(JSON.stringify(doc)).not.toContain(a.email)

        await users.deleteAccount(a.id)
        await users.deleteAccount(b.id)
    })
})
