import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../config/prisma'
import { FamilyRepository } from '../../repositories/family.repository'
import { UserRepository } from '../../repositories/user.repository'
import { FamilyAccessService } from '../../services/family-access.service'
import { seedCouple } from './account-fixture'

afterAll(async () => {
    await prisma.$disconnect()
})

const families = new FamilyRepository()
const users = new UserRepository()
const access = new FamilyAccessService(users)

// PRD-002, seção 5.5: sair do casal corta o acesso na hora, dos dois lados.
describe('sair do casal (banco real)', () => {
    it('quem sai deixa de ver e de ser visto; a conta do casal fica com quem fica', async () => {
        const { family, a, b, couple } = await seedCouple(prisma)
        expect(await access.canRead(b.id, a.id)).toBe(true)

        expect(await families.leaveFamily(a.id)).toBe('OK')

        expect(await access.canRead(b.id, a.id)).toBe(false)
        expect(await access.canRead(a.id, b.id)).toBe(false)
        expect(await access.canWrite(a.id, couple.id)).toBe(false)
        expect(await access.canWrite(b.id, couple.id)).toBe(true)
        expect((await prisma.user.findUnique({ where: { id: a.id } }))?.familyId).toBeNull()
        expect(await prisma.transaction.count({ where: { userId: a.id } })).toBeGreaterThan(0)
        expect(await prisma.family.findUnique({ where: { id: family.id } })).not.toBeNull()

        expect(await families.leaveFamily(b.id)).toBe('OK')

        expect(await prisma.user.findUnique({ where: { id: couple.id } })).toBeNull()
        expect(await prisma.family.findUnique({ where: { id: family.id } })).toBeNull()
        expect(await families.leaveFamily(b.id)).toBe('NOT_IN_FAMILY')

        await users.deleteAccount(a.id)
        await users.deleteAccount(b.id)
    })
})
