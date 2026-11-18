import { Prisma, Transaction, TransactionStatus, Category, Card, CategorizedBy, PaymentMethod } from '@prisma/client'

export interface TransactionFilters {
    userId: string
    month?: string // YYYY-MM
    // Recorte explícito (inclusivo) — tem precedência sobre `month`. Usado
    // quando o "mês" financeiro da conta não começa no dia 1.
    dateFrom?: Date
    dateTo?: Date
    type?: 'INCOME' | 'EXPENSE'
    status?: TransactionStatus
    cardId?: string
    categoryId?: string
}

export type TransactionWithDetails = Transaction & {
    category: Category | null,
    card: Card | null,
    children?: Transaction[]
}

export interface UncategorizedTransaction {
    id: string
    description: string
    originalDescription: string | null
    merchantKey: string | null
    amount: number
    date: Date
    type: 'INCOME' | 'EXPENSE'
    cardId: string | null
    paymentMethod: PaymentMethod | null
}

export interface ITransactionRepository {
    create(data: Prisma.TransactionUncheckedCreateInput): Promise<TransactionWithDetails>
    findAll(filters: TransactionFilters): Promise<TransactionWithDetails[]>
    findAllForCouple(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>): Promise<TransactionWithDetails[]>
    // Mesmos filtros, sem categoria/cartão/filhos (lista enxuta pro app).
    findAllCompact(filters: TransactionFilters): Promise<Transaction[]>
    findAllForCoupleCompact(coupleUserId: string, personalUserIds: string[], filters: Omit<TransactionFilters, 'userId'>): Promise<Transaction[]>
    findById(id: string): Promise<TransactionWithDetails | null>
    // Só descrição e data de várias transações numa consulta (revisão da Pluggy).
    findSummariesByIds(ids: string[]): Promise<Array<{ id: string; description: string; date: Date; status: 'PENDING' | 'PAID' | 'CANCELLED' }>>
    findByParentId(parentId: string): Promise<TransactionWithDetails[]>
    findPendingByUserId(userId: string): Promise<TransactionWithDetails[]>
    findByCardAndMonth(cardId: string, userId: string): Promise<TransactionWithDetails[]>
    update(id: string, data: Prisma.TransactionUncheckedUpdateInput): Promise<TransactionWithDetails>
    updateMany(ids: string[], data: Prisma.TransactionUncheckedUpdateInput): Promise<Prisma.BatchPayload>
    cancelSeriesFrom(userId: string, headId: string, fromDate: Date): Promise<Prisma.BatchPayload>
    reassignCard(userId: string, fromCardId: string, toCardId: string): Promise<Prisma.BatchPayload>
    delete(id: string): Promise<Transaction>
    deleteAllByUserId(userId: string): Promise<Prisma.BatchPayload>
    countByCategory(categoryId: string): Promise<number>
    // Import de extrato: quais desses FITIDs já foram importados antes (dedup).
    findExistingExternalIds(userId: string, externalIds: string[]): Promise<string[]>
    // Lançamentos do banco que a pessoa descartou (desmarcou na revisão ou
    // apagou): o sync não os traz de volta.
    findIgnoredExternalIds(userId: string, externalIds: string[]): Promise<string[]>
    ignoreExternalIds(userId: string, externalIds: string[]): Promise<void>
    // Import de extrato: última descrição/categoria usadas para cada descrição
    // crua do banco já vista antes, pra sugerir nome+categoria automaticamente.
    // Uma linha por descrição crua + tipo (receita/despesa).
    findMostRecentByOriginalDescriptions(userId: string, originalDescriptions: string[]): Promise<Array<{ originalDescription: string; description: string; categoryId: string; type: 'INCOME' | 'EXPENSE' }>>
    // Import de extrato: última categoria usada para cada prefixo de adquirente
    // (ex: "Ifd*") já visto antes — fallback quando não há match exato da
    // descrição crua, já que o sufixo (loja/pedido) muda a cada compra.
    findMostRecentByDescriptionPrefixes(userId: string, prefixes: string[]): Promise<Array<{ prefix: string; categoryId: string }>>
    // Sugestão por comerciante: quantas transações já classificadas de cada
    // merchantKey caíram em cada categoria (por tipo) desde `since`.
    countCategoriesByMerchantKeys(
        userId: string,
        merchantKeys: string[],
        since: Date,
    ): Promise<Array<{ merchantKey: string; categoryId: string; type: 'INCOME' | 'EXPENSE'; count: number }>>
    // Categorias mais usadas (atalhos do lançamento rápido): transações já
    // classificadas criadas desde `since`, mais recentes primeiro.
    findCategorizedSince(userId: string, type: 'INCOME' | 'EXPENSE', since: Date, limit: number): Promise<Array<{ categoryId: string; createdAt: Date; manual: boolean }>>
    // Fallback das mais usadas: contagem por categoria em todo o histórico, maior primeiro.
    countByCategoryForType(userId: string, type: 'INCOME' | 'EXPENSE'): Promise<Array<{ categoryId: string; count: number }>>
    // Caixa de entrada: receita/despesa sem categoria e não cancelada, mais
    // recentes primeiro (limitado — o total vem de countUncategorized).
    findUncategorized(userId: string, limit: number): Promise<UncategorizedTransaction[]>
    countUncategorized(userId: string): Promise<number>
    // Categorizar em lote: dono e tipo de cada id, pra validar antes de gravar.
    findOwnershipByIds(ids: string[]): Promise<Array<{ id: string; userId: string; type: 'INCOME' | 'EXPENSE'; merchantKey: string | null; description: string }>>
    // Aprendizado de regra: as últimas classificações MANUAIS de um
    // comerciante (mais recentes primeiro).
    findLastManualByMerchantKey(userId: string, merchantKey: string, limit: number): Promise<Array<{ id: string; categoryId: string | null; description: string }>>
    // Regras sugeridas: todas as classificações MANUAIS com comerciante
    // (mais recentes primeiro, até `limit`).
    findManualCategorizedWithMerchant(userId: string, limit: number): Promise<Array<{ merchantKey: string | null; categoryId: string | null; description: string }>>
    // Só atualiza ids da própria conta (userId no where é a última barreira).
    setCategoryForUser(userId: string, ids: string[], categoryId: string, categorizedBy: CategorizedBy): Promise<Prisma.BatchPayload>
    // Import de extrato: pendências em aberto do mesmo cartão/conta e mês do
    // lançamento importado — candidatas a "essa é a mesma conta" (ex: recorrência
    // do Wellhub pré-cadastrada como pendente, que o débito automático do extrato
    // deve dar baixa em vez de virar uma transação nova).
    findPendingCandidatesByCard(
        userId: string,
        cardId: string,
        type: 'INCOME' | 'EXPENSE',
        monthStart: Date,
        monthEnd: Date,
    ): Promise<Array<{ id: string; description: string; amount: number }>>
    // Sincronização Pluggy: uma transferência lançada manualmente (tela /transfer,
    // sem externalId) pode ser a MESMA movimentação que acabou de chegar do banco
    // — candidata por cartão + valor exato + data próxima + categoria de
    // transferência (via Category.excludedFromTotals). Só considera transações já
    // pagas e ainda sem externalId (evita re-matchar uma que já foi vinculada).
    findManualTransferDuplicate(
        userId: string,
        cardId: string,
        amount: number,
        date: Date,
        toleranceDays: number,
    ): Promise<{ id: string; description: string; date: Date } | null>
    // "Essa pendência já foi paga?" (ver utils/pending-payment-match.ts).
    // Contas a pagar/receber em aberto entre as datas — fora o lado crédito
    // (fatura de cartão, que tem outra conciliação).
    findPendingBillsForMatching(userId: string, from: Date, to: Date): Promise<PendingBillForMatching[]>
    // Lançamentos do banco já registrados que podem ser o pagamento de uma
    // pendência: pagos, com externalId, avulsos (não são parcela/recorrência
    // planejada no app) e que não são transferência/pagamento de fatura.
    findBankPaymentCandidates(userId: string, from: Date, to: Date): Promise<BankPaymentCandidate[]>
    // Dá baixa na pendência com os dados do lançamento do banco e apaga o
    // lançamento (que vira a própria pendência paga) — tudo ou nada.
    settlePendingWithBankTransaction(
        pendingId: string,
        bankTransactionId: string,
        data: { amount: number; date: Date; cardId: string | null; paymentMethod: 'CREDIT' | 'DEBIT' | null; externalId: string; originalDescription: string | null; categoryId?: string },
    ): Promise<void>
    addDismissedPaymentMatch(pendingId: string, bankTransactionId: string): Promise<void>
}

export interface PendingBillForMatching {
    id: string
    description: string
    amount: number
    date: Date
    type: 'INCOME' | 'EXPENSE'
    cardId: string | null
    categoryId: string | null
    dismissedPaymentMatchIds: string[]
}

export interface BankPaymentCandidate {
    id: string
    description: string
    originalDescription: string | null
    amount: number
    date: Date
    type: 'INCOME' | 'EXPENSE'
    cardId: string | null
    cardName: string | null
    paymentMethod: 'CREDIT' | 'DEBIT' | null
    externalId: string
    categoryId: string | null
}
