// E-mails gravados antes da normalização (patch de segurança): passa todos pra
// minúsculo e sem espaço, que é como o cadastro, o login e ADMIN_EMAILS
// comparam agora.
//
// Se duas contas viram o mesmo e-mail (ex: "Ana@x.com" e "ana@x.com"), NENHUMA
// delas é alterada: o script lista o conflito pra resolver à mão (uma delas
// pode ser uma conta criada pra se passar pelo admin).
//
// Idempotente: rodar de novo não muda nada que já está normalizado.
//
// Uso:
//   DRY_RUN=1 npx tsx scripts/normalize-emails.ts   # só mostra o que faria
//   npx tsx scripts/normalize-emails.ts             # aplica
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'
const prisma = new PrismaClient()

async function main() {
    const users = await prisma.user.findMany({ select: { id: true, email: true, createdAt: true } })

    const byNormalized = new Map<string, typeof users>()
    for (const user of users) {
        const key = user.email.trim().toLowerCase()
        byNormalized.set(key, [...(byNormalized.get(key) ?? []), user])
    }

    let changed = 0
    let conflicts = 0
    for (const [normalized, group] of byNormalized) {
        if (group.length > 1) {
            conflicts++
            console.warn(`CONFLITO ${normalized}:`)
            for (const u of group) console.warn(`  - ${u.id} "${u.email}" criado em ${u.createdAt.toISOString()}`)
            continue
        }

        const [user] = group
        if (user.email === normalized) continue
        console.log(`${user.id}: "${user.email}" → "${normalized}"`)
        if (!DRY_RUN) await prisma.user.update({ where: { id: user.id }, data: { email: normalized } })
        changed++
    }

    console.log(`\n${DRY_RUN ? '[DRY RUN] ' : ''}${changed} e-mail(s) normalizado(s), ${conflicts} conflito(s) pra resolver à mão.`)
}

main()
    .catch((error) => {
        console.error(error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
