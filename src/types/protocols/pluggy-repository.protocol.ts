import { Prisma, PluggyConnection, PluggyItem, PluggyAccountMapping, PluggyPendingTransaction, PluggyInvestment, PaymentMethod } from '@prisma/client'

export type PluggyConnectionWithItems = PluggyConnection & {
    items: (PluggyItem & { accountMappings: PluggyAccountMapping[] })[]
}

export type PluggyAccountMappingWithItem = PluggyAccountMapping & { item: PluggyItem }

// Uma linha do "registro de identidade" — de qual usuário da família é essa
// conta mapeada, junto com os dados de identificação capturados da Pluggy.
export type PluggyIdentityEntry = {
    cardId: string
    userId: string // dono dessa conta (userId da PluggyConnection, não do request)
    ownerName: string | null
    taxNumber: string | null
    transferNumber: string | null
    // Lado do cartão que essa conta mapeada representa (relevante só em
    // cartão combinado) — quando é CREDIT, um PIX pra essa conta é o
    // pagamento da fatura desse cartão, não uma transferência comum.
    paymentMethod: PaymentMethod | null
}

// Item com o nome dos cartões ligados a ele — o aviso de conexão quebrada
// precisa dizer "com qual banco".
export type PluggyItemWithCards = PluggyItem & {
    accountMappings: (PluggyAccountMapping & { card: { name: string; bankName: string } })[]
}

export type PluggyItemHealthData = {
    bankStatus: string | null
    bankExecutionStatus: string | null
    bankErrorCode: string | null
    consentExpiresAt: Date | null
    bankUpdatedAt: Date | null
    healthCheckedAt: Date
}

export type PluggyInvestmentWithAllocations = PluggyInvestment & {
    allocations: { savingsGoalId: string; amount: Prisma.Decimal; savingsGoal: { name: string } }[]
}

export type PluggyInvestmentData = {
    pluggyInvestmentId: string
    name: string
    type: string
    subtype: string | null
    issuer: string | null
    balance: number
    amountOriginal: number | null
    status: string | null
    rate: number | null
    rateType: string | null
    fixedAnnualRate: number | null
    dueDate: Date | null
    bankUpdatedAt: Date | null
}

export type PluggyPendingWithMapping = PluggyPendingTransaction & {
    accountMapping: PluggyAccountMappingWithItem
}

export interface IPluggyRepository {
    findConnectionByUserId(userId: string): Promise<PluggyConnectionWithItems | null>
    // Trava do sync: marca syncStartedAt = `now` só se não houver trava ou se a
    // existente for anterior a `staleBefore` (abandonada) — atômico no banco,
    // então dois syncs simultâneos nunca pegam a trava juntos.
    tryAcquireSyncLock(connectionId: string, now: Date, staleBefore: Date): Promise<boolean>
    // Solta só a trava que essa execução pegou (mesmo `startedAt`).
    releaseSyncLock(connectionId: string, startedAt: Date): Promise<void>
    upsertConnection(userId: string, clientIdCiphertext: string, clientSecretCiphertext: string): Promise<PluggyConnection>
    findConnectionById(id: string): Promise<PluggyConnectionWithItems | null>
    setWebhook(connectionId: string, webhookId: string | null, webhookSecretHash: string | null, webhookEvent?: string | null): Promise<void>
    setWebhookEvent(connectionId: string, webhookEvent: string): Promise<void>
    markBankNotifyPending(connectionId: string, since: Date): Promise<void>
    clearBankNotifyPending(connectionId: string): Promise<void>
    countPendingCreatedSince(userId: string, since: Date): Promise<number>

    createItem(connectionId: string, pluggyItemId: string, syncFromDate?: Date): Promise<PluggyItem>
    findItemById(id: string): Promise<PluggyItem | null>
    findItemByPluggyItemId(pluggyItemId: string): Promise<PluggyItem | null>
    updateItemLastSyncedAt(id: string, date: Date | null): Promise<PluggyItem>
    updateItemSyncFromDate(id: string, syncFromDate: Date | null): Promise<PluggyItem>
    deleteItem(id: string): Promise<PluggyItem>
    updateItemHealth(id: string, data: PluggyItemHealthData): Promise<void>
    findItemsWithCardsByUserId(userId: string): Promise<PluggyItemWithCards[]>

    // Investimentos (Open Finance) — upsert por id da Pluggy; a ligação com a
    // reserva (`savingsGoalId`) nunca é mexida pelo sync.
    upsertInvestment(itemId: string, data: PluggyInvestmentData): Promise<PluggyInvestment>
    findInvestmentsByUserId(userId: string): Promise<PluggyInvestmentWithAllocations[]>
    findInvestmentForUser(userId: string, id: string): Promise<PluggyInvestment | null>
    setInvestmentSavingsGoal(id: string, savingsGoalId: string | null): Promise<PluggyInvestment>
    // Soma do saldo dos investimentos ligados a cada reserva da lista.
    sumInvestmentBalanceByGoal(savingsGoalIds: string[]): Promise<Map<string, number>>
    findLinkedSavingsGoalIds(userId: string): Promise<string[]>

    // Descarta pendências já geradas por um sync anterior, datadas antes do
    // corte escolhido — complementa `syncFromDate` (que só evita gerar NOVAS
    // pendências antigas) pra também limpar o que já tinha caído na fila.
    deletePendingBefore(itemId: string, before: Date): Promise<Prisma.BatchPayload>

    createAccountMapping(
        itemId: string,
        pluggyAccountId: string,
        cardId: string,
        paymentMethod?: PaymentMethod,
        identity?: { ownerName: string | null; taxNumber: string | null; transferNumber: string | null },
    ): Promise<PluggyAccountMapping>
    findAccountMappingsByUserId(userId: string): Promise<PluggyAccountMappingWithItem[]>
    findAccountMappingById(id: string): Promise<PluggyAccountMappingWithItem | null>
    // Registro de identidade pra reconhecer transferência automaticamente —
    // todas as contas já mapeadas por qualquer usuário da lista (eu + família).
    findIdentityRegistry(userIds: string[]): Promise<PluggyIdentityEntry[]>

    upsertPendingTransaction(data: Prisma.PluggyPendingTransactionUncheckedCreateInput): Promise<PluggyPendingTransaction>
    // Atualiza só os campos calculados pelo sistema (sugestão/match de fatura)
    // de uma linha JÁ pendente, e só se a pessoa ainda não decidiu nada nela —
    // pra um sync novo poder refletir uma melhoria no algoritmo sem sobrescrever
    // uma decisão/edição que ela já tenha feito.
    refreshMatchIfUndecided(externalId: string, data: { matchedInvoiceCardId: string | null; matchedInvoiceMonth: string | null }): Promise<void>
    // Mesma ideia, pro match de "essa transferência já foi lançada manualmente"
    // — só atualiza se a pessoa ainda não decidiu (duplicateDecision null).
    setPendingBillId(externalId: string, pluggyBillId: string): Promise<void>
    refreshManualMatchIfUndecided(externalId: string, matchedManualTransactionId: string | null): Promise<void>
    // Sugestão de destino de transferência (CPF/conta) — pura metadata pro
    // seletor da revisão pré-preencher, nunca é a categoria/decisão em si, e o
    // valor local escolhido pela pessoa sempre tem prioridade no frontend —
    // por isso não precisa de guarda "só se ainda não decidiu" feito os outros.
    // `categoryIdIfUnset`, se vier, só é aplicado quando a linha ainda estiver
    // com categoria null (nunca foi tocada) — nesse caso é seguro fechar a
    // categorização automaticamente, sem risco de sobrescrever uma escolha.
    refreshTransferMatch(
        externalId: string,
        data: { matchedTransferCardId: string | null; matchedTransferMemberId: string | null; categoryIdIfUnset?: string },
    ): Promise<void>
    findExistingPendingExternalIds(externalIds: string[]): Promise<string[]>
    // Some da fila de revisão uma pendência que passou a ser reconhecida como
    // "não deveria ter virado pendência" num sync novo (ex: espelho de
    // pagamento de fatura do lado cartão) — mesma ideia de `deletePendingBefore`,
    // só que por externalId em vez de data de corte.
    deletePendingByExternalIds(externalIds: string[]): Promise<Prisma.BatchPayload>
    // Mesmo que o de cima, mas só entre as pendências de um item — usado pelo
    // webhook `transactions/deleted`, que diz o item.
    deletePendingByExternalIdsForItem(pluggyItemId: string, externalIds: string[]): Promise<Prisma.BatchPayload>
    findPendingByExternalIdsForItem(pluggyItemId: string, externalIds: string[]): Promise<PluggyPendingTransaction[]>
    findPendingByUserId(userId: string): Promise<PluggyPendingWithMapping[]>
    findPendingByIds(userId: string, ids: string[]): Promise<PluggyPendingWithMapping[]>
    updatePending(id: string, data: Prisma.PluggyPendingTransactionUpdateInput): Promise<PluggyPendingTransaction>
    deletePendingByIds(ids: string[]): Promise<Prisma.BatchPayload>
    countPendingByUserId(userId: string): Promise<number>
}
