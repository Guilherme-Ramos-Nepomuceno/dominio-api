// Estorno como categoria de sistema — ajuste dos dados que já existem.
//
// Para cada conta:
// 1. garante a categoria "Estorno" (isRefund). Se a pessoa já tinha criado uma
//    "estorno"/"reembolso"/"devolução" na mão, ESSA vira a de sistema (mesmo
//    id, mesmos lançamentos) — nunca fica com duas;
// 2. liga cada estorno à categoria da compra estornada (de onde ele passa a
//    descontar nos totais). Sem compra encontrada, desconta no próprio Estorno.
//
// Idempotente: rodar de novo não duplica categoria nem religa estorno já ligado.
//
// Uso:
//   DRY_RUN=1 npx tsx scripts/backfill-refunds.ts   # só mostra o que faria
//                                                    # (funciona ANTES da migration)
//   npx tsx scripts/backfill-refunds.ts             # aplica (precisa da migration
//                                                    # 20261110130000_refund_category)
import 'reflect-metadata'
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { RefundService } from '../src/services/refund.service'
import { REFUND_CATEGORY, REFUND_LOOKBACK_DAYS, RefundCandidate, isRefundCategoryName, pickRefundedPurchase } from '../src/utils/refund'

const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'
const DAY_MS = 24 * 60 * 60 * 1000
const prisma = new PrismaClient()
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

async function migrated(): Promise<boolean> {
    const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*)::bigint AS n FROM information_schema.columns WHERE table_name = 'Category' AND column_name = 'isRefund'`
    return Number(rows[0]?.n ?? 0) > 0
}

// Ensaio sem as colunas novas: acha a categoria de estorno pelo nome e simula
// a ligação com as mesmas regras do RefundService.
async function dryRunWithoutMigration(userId: string, categoryNames: Map<string, string>) {
    const cats = await prisma.category.findMany({ where: { userId }, select: { id: true, name: true, type: true } })
    const homonym = cats.find((c) => isRefundCategoryName(c.name) && c.type === 'INCOME') ?? cats.find((c) => isRefundCategoryName(c.name))
    if (!homonym) return { action: `cria "${REFUND_CATEGORY.name}"`, links: [] as string[], refunds: 0 }

    const refunds = await prisma.transaction.findMany({
        where: { userId, categoryId: homonym.id, status: { not: 'CANCELLED' } },
        select: { id: true, date: true, amount: true, cardId: true, merchantKey: true, description: true },
        orderBy: { date: 'asc' },
    })
    const used = new Set<string>()
    const links: string[] = []
    for (const refund of refunds) {
        const rows = await prisma.transaction.findMany({
            where: {
                userId, cardId: refund.cardId, type: 'EXPENSE', status: { not: 'CANCELLED' },
                date: { gte: new Date(refund.date.getTime() - REFUND_LOOKBACK_DAYS * DAY_MS), lte: refund.date },
                category: { type: 'EXPENSE', excludedFromTotals: false },
            },
            select: { id: true, date: true, amount: true, merchantKey: true, categoryId: true, description: true },
        })
        const candidates: RefundCandidate[] = rows.filter((r) => r.categoryId).map((r) => ({ id: r.id, date: r.date, amount: Number(r.amount), merchantKey: r.merchantKey, categoryId: r.categoryId! }))
        const purchase = pickRefundedPurchase({ amount: Number(refund.amount), merchantKey: refund.merchantKey }, candidates, used)
        const line = `${refund.date.toISOString().slice(0, 10)} ${brl(Number(refund.amount))} "${refund.description.slice(0, 40)}"`
        if (purchase) {
            const p = rows.find((r) => r.id === purchase.id)!
            links.push(`${line} → desconta de ${categoryNames.get(purchase.categoryId) ?? purchase.categoryId} (compra ${p.date.toISOString().slice(0, 10)} ${brl(Number(p.amount))} "${p.description.slice(0, 30)}")`)
        } else {
            links.push(`${line} → sem compra encontrada, desconta no próprio Estorno`)
        }
    }
    return { action: `converte "${homonym.name}" (${homonym.type}) na categoria de sistema "${REFUND_CATEGORY.name}"`, links, refunds: refunds.length }
}

async function main() {
    const hasColumns = await migrated()
    if (!DRY_RUN && !hasColumns) throw new Error('Rode a migration 20261110130000_refund_category antes de aplicar.')

    const users = await prisma.user.findMany({ select: { id: true, name: true } })
    const categoryNames = new Map((await prisma.category.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]))
    console.log(`${DRY_RUN ? '[ENSAIO] ' : ''}${users.length} contas · migration ${hasColumns ? 'aplicada' : 'ainda NÃO aplicada'}`)

    let created = 0
    let converted = 0
    let linkedTotal = 0
    const service = new RefundService()

    for (const user of users) {
        if (!hasColumns) {
            const result = await dryRunWithoutMigration(user.id, categoryNames)
            if (result.action.startsWith('cria')) { created++; continue }
            converted++
            console.log(`\n${user.name}: ${result.action} · ${result.refunds} estornos`)
            for (const l of result.links) console.log(`   ${l}`)
            continue
        }

        const before = await prisma.category.findFirst({ where: { userId: user.id, isRefund: true }, select: { id: true } })
        const homonym = before ? null : (await prisma.category.findMany({ where: { userId: user.id }, select: { id: true, name: true } })).find((c) => isRefundCategoryName(c.name))
        if (!before) {
            if (homonym) converted++
            else created++
        }
        if (!DRY_RUN) await service.ensureRefundCategory(user.id)

        const links: string[] = []
        const n = await service.linkRefunds(user.id, {
            dryRun: DRY_RUN,
            onLink: (l) => links.push(`${l.refundDate.toISOString().slice(0, 10)} ${brl(l.amount)} → desconta de ${categoryNames.get(l.categoryId) ?? l.categoryId}`),
        })
        linkedTotal += n
        if (homonym || n > 0) {
            console.log(`\n${user.name}: ${homonym ? `"${homonym.name}" virou a categoria de sistema` : 'Estorno'} · ${n} estornos ligados`)
            for (const l of links) console.log(`   ${l}`)
        }
    }

    console.log(`\nResumo: ${created} contas ganham a categoria Estorno · ${converted} convertidas (sem duplicar)${hasColumns ? ` · ${linkedTotal} estornos ligados à compra` : ''}`)
    await prisma.$disconnect()
}

main().catch(async (e) => {
    console.error(e?.message ?? e)
    await prisma.$disconnect()
    process.exit(1)
})
