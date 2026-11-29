import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../config/prisma'
import { UserRepository } from '../../repositories/user.repository'
import { countAllTables, createUser, seedCouple, seedFullAccount } from './account-fixture'

afterAll(async () => {
    await prisma.$disconnect()
})

const repository = new UserRepository()

// PRD-002, seção 5.4: excluir é excluir. Cada teste compara a contagem de
// TODAS as tabelas antes e depois, então uma tabela nova ligada ao usuário
// sem cascade quebra este teste sem ninguém precisar lembrar dela.
describe('exclusão da conta (banco real)', () => {
    it('pessoa sozinha: não sobra nenhuma linha', async () => {
        const before = await countAllTables(prisma)
        const user = await createUser(prisma)
        await seedFullAccount(prisma, user.id)

        await repository.deleteAccount(user.id)

        expect(await countAllTables(prisma)).toEqual(before)
    })

    it('casal: o primeiro a sair deixa a conta do casal com o outro; o último leva tudo', async () => {
        const before = await countAllTables(prisma)
        const { family, a, b, couple } = await seedCouple(prisma)
        await prisma.familyInvite.create({
            data: { familyId: family.id, token: `pend-${a.id}`, expiresAt: new Date('2099-01-01'), createdById: a.id },
        })

        await repository.deleteAccount(a.id)

        expect(await prisma.user.findUnique({ where: { id: a.id } })).toBeNull()
        expect((await prisma.user.findUnique({ where: { id: b.id } }))?.familyId).toBe(family.id)
        expect(await prisma.user.findUnique({ where: { id: couple.id } })).not.toBeNull()
        expect(await prisma.transaction.count({ where: { userId: couple.id } })).toBeGreaterThan(0)
        expect(await prisma.familyInvite.count({ where: { familyId: family.id, status: 'PENDING' } })).toBe(0)

        await repository.deleteAccount(b.id)

        expect(await prisma.family.findUnique({ where: { id: family.id } })).toBeNull()
        expect(await prisma.user.findUnique({ where: { id: couple.id } })).toBeNull()
        expect(await countAllTables(prisma)).toEqual(before)
    })

    it('pessoa fora de casal com conta do casal de outra família intacta', async () => {
        const other = await seedCouple(prisma)
        const solo = await createUser(prisma)
        await seedFullAccount(prisma, solo.id)
        const otherBefore = await prisma.transaction.count({ where: { userId: { in: [other.a.id, other.b.id, other.couple.id] } } })

        await repository.deleteAccount(solo.id)

        expect(await prisma.transaction.count({ where: { userId: { in: [other.a.id, other.b.id, other.couple.id] } } })).toBe(otherBefore)
        await repository.deleteAccount(other.a.id)
        await repository.deleteAccount(other.b.id)
    })
})
