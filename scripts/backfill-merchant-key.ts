// Preenche Transaction.merchantKey nas transações criadas antes da Fase 1
// (registro sem atrito). A migration não consegue fazer isso sozinha — a
// normalização do comerciante é código TS (src/utils/merchant-key.ts), não SQL.
//
// Idempotente: só olha linhas com merchantKey IS NULL, então pode ser rodado
// de novo (ou interrompido no meio e retomado) sem estragar nada. Percorre em
// lotes por id (cursor), então descrições que não geram chave (ficam null)
// não fazem o script girar pra sempre.
//
// Uso:
//   npm run backfill:merchant-key            # grava
//   DRY_RUN=1 npm run backfill:merchant-key  # só conta o que faria
//   BATCH_SIZE=500 npm run backfill:merchant-key
import { PrismaClient } from '@prisma/client'
import { normalizeMerchantKey } from '../src/utils/merchant-key'

const BATCH_SIZE = Math.max(1, Number(process.env.BATCH_SIZE) || 1000)
const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'

async function main() {
    const prisma = new PrismaClient()
    let cursor: string | undefined
    let scanned = 0
    let updated = 0
    let withoutKey = 0

    try {
        for (;;) {
            const rows = await prisma.transaction.findMany({
                where: { merchantKey: null, ...(cursor ? { id: { gt: cursor } } : {}) },
                select: { id: true, description: true, originalDescription: true },
                orderBy: { id: 'asc' },
                take: BATCH_SIZE,
            })
            if (rows.length === 0) break
            cursor = rows[rows.length - 1].id
            scanned += rows.length

            // Agrupa por chave: um updateMany por comerciante do lote, em vez
            // de um update por transação.
            const idsByKey = new Map<string, string[]>()
            for (const row of rows) {
                const key = normalizeMerchantKey(row.originalDescription || row.description)
                if (!key) {
                    withoutKey++
                    continue
                }
                idsByKey.set(key, [...(idsByKey.get(key) ?? []), row.id])
            }

            if (!DRY_RUN && idsByKey.size > 0) {
                await prisma.$transaction(
                    Array.from(idsByKey.entries()).map(([merchantKey, ids]) =>
                        // `merchantKey: null` no where mantém idempotente mesmo se
                        // o app preencher a linha enquanto o script roda.
                        prisma.transaction.updateMany({ where: { id: { in: ids }, merchantKey: null }, data: { merchantKey } }),
                    ),
                )
            }
            updated += Array.from(idsByKey.values()).reduce((sum, ids) => sum + ids.length, 0)

            console.log(`[backfill-merchant-key] ${scanned} lidas, ${updated} com chave${DRY_RUN ? ' (dry run)' : ''}, ${withoutKey} sem chave`)
        }
    } finally {
        await prisma.$disconnect()
    }

    console.log(`[backfill-merchant-key] fim: ${scanned} lidas, ${updated} ${DRY_RUN ? 'seriam atualizadas' : 'atualizadas'}, ${withoutKey} sem comerciante reconhecível`)
}

main().catch((error) => {
    console.error('[backfill-merchant-key] falhou:', error)
    process.exit(1)
})
