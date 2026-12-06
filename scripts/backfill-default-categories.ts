// Categorias padrão para contas que ficaram sem nenhuma (ADR-023).
//
// Até aqui, o front criava as categorias da conta do casal na primeira tela
// que pedia a lista. Agora só o backend cria. Uma conta do casal criada e
// nunca aberta antes do deploy ficaria sem categorias; este script cria nela
// as mesmas categorias e grupos do cadastro (CategoryGroupService).
//
// Pega toda conta real (pessoal ou do casal) com zero categorias. Conta demo
// fica de fora: ela nasce com os próprios dados e some em 24 h.
//
// Idempotente: conta que já tem categoria não é tocada.
//
// Uso:
//   DRY_RUN=1 npx tsx scripts/backfill-default-categories.ts   # só mostra o que faria
//   npx tsx scripts/backfill-default-categories.ts             # aplica
import 'reflect-metadata'
import 'dotenv/config'
import { container } from '../src/containers'
import { TOKENS } from '../src/containers/constants'
import { prisma } from '../src/config/prisma'
import type { ICategoryGroupUseCase } from '../src/types/usecases/category-group.usecase'

const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'

async function main() {
    const accounts = await prisma.user.findMany({
        where: { isDemo: false, categories: { none: {} } },
        select: { id: true, accountType: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
    })

    console.log(`${accounts.length} conta(s) sem categoria${DRY_RUN ? ' (DRY_RUN: nada é gravado)' : ''}`)
    if (accounts.length === 0 || DRY_RUN) {
        for (const a of accounts) console.log(`  - ${a.id} ${a.accountType} criada em ${a.createdAt.toISOString()}`)
        return
    }

    const categoryGroups = container.resolve<ICategoryGroupUseCase>(TOKENS.CategoryGroupService)
    for (const a of accounts) {
        await categoryGroups.createDefaultCategories(a.id)
        console.log(`  ✓ ${a.id} ${a.accountType}`)
    }
}

main()
    .catch((error) => {
        console.error(error)
        process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
