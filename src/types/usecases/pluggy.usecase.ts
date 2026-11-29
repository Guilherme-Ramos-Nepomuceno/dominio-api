export interface PluggyAccountMappingDTO {
    id: string
    pluggyAccountId: string
    cardId: string
    paymentMethod?: 'CREDIT' | 'DEBIT'
}

// Saúde da conexão (ver utils/pluggy-item-health.ts). `health` é o resumo
// pra tela; os outros campos são o que a Pluggy disse por último.
export interface PluggyItemHealthDTO {
    health: 'OK' | 'ATTENTION' | 'RECONNECT' | 'DELETED' | 'UNKNOWN'
    healthReason: string | null
    bankStatus: string | null
    consentExpiresAt: string | null
    consentDaysLeft: number | null
    bankUpdatedAt: string | null
}

export interface PluggyItemStatusDTO extends Partial<PluggyItemHealthDTO> {
    id: string
    pluggyItemId: string
    lastSyncedAt: string | null
    // Corte pra primeira sincronização (evita puxar até 12 meses de histórico
    // de uma vez) — só tem efeito enquanto `lastSyncedAt` ainda for null.
    syncFromDate: string | null
    accountMappings: PluggyAccountMappingDTO[]
}

export interface PluggyConnectionStatusDTO {
    connected: boolean
    items: PluggyItemStatusDTO[]
    // Webhook registrado na Pluggy: o app sincroniza (e avisa) sozinho quando
    // o banco atualiza, sem esperar a pessoa abrir.
    webhookActive: boolean
}

// Formato mínimo que a Pluggy devolve por conta (só o que usamos aqui pra
// popular o passo de mapear conta -> Card no frontend).
export interface PluggyAccountDTO {
    id: string
    name: string
    type: string // "BANK" | "CREDIT" na Pluggy
    subtype?: string
    balance: number
}

// Resultado de um sync que rodou de fato. `skipped: false` distingue do
// resultado "não rodou" (SyncSkippedDTO); a contagem de transações puladas
// (já importadas antes / espelhos ignorados), que antes vinha em `skipped`,
// agora vem em `skippedCount`.
export interface SyncResultDTO {
    created: number
    skipped: false
    skippedCount: number
    // Com a sincronização direta ligada: quantas entraram sem revisão.
    autoConfirmedCount: number
}

// NO_CONNECTION: sem conexão ou sem conta mapeada (só no modo automático).
// RECENT: algum item sincronizou há menos de 6h (só no modo automático).
// IN_PROGRESS: outro sync da mesma conexão começou há menos de 30 min.
// FAILED: o sync automático falhou (o erro é registrado, não devolvido).
export type SyncSkipReason = 'NO_CONNECTION' | 'RECENT' | 'IN_PROGRESS' | 'FAILED'

export interface SyncSkippedDTO {
    skipped: true
    reason: SyncSkipReason
    created: 0
}

// Espelha ReviewRow do frontend (app/cards/components/import-review/types.ts)
// — é o formato que a tela de revisão já sabe renderizar.
export interface PluggyPendingRowDTO {
    id: string
    externalId: string
    date: string
    amount: number
    type: 'INCOME' | 'EXPENSE'
    originalDescription: string
    suggestedDescription: string
    suggestedCategoryId: string | null
    // De onde veio a sugestão (RULE/HISTORY/MERCHANT/PLUGGY/DICTIONARY) e a
    // categoria crua da Pluggy — nulos em linha antiga.
    suggestionSource: 'MANUAL' | 'RULE' | 'HISTORY' | 'MERCHANT' | 'PLUGGY' | 'DICTIONARY' | null
    pluggyCategory: string | null
    description: string
    categoryId: string | null
    include: boolean
    isDuplicate: false
    pendingMatch: null
    cardId: string
    paymentMethod?: 'CREDIT' | 'DEBIT'
    // Item da Pluggy (banco) de onde essa pendência veio — permite a tela
    // agrupar/filtrar a revisão por banco em vez de misturar tudo.
    itemId: string
    // Detectado no sync: parece ser o pagamento de uma fatura em aberto desse
    // cartão/mês (descrição com "fatura" + valor batendo com o total
    // pendente). Confirmando, marca as compras como pagas em vez de criar
    // uma transação de despesa nova (senão duplicaria o gasto).
    matchedInvoiceCardId?: string
    matchedInvoiceMonth?: string // "YYYY-MM"
    invoicePaymentDecision?: 'YES' | 'NO'
    // Detectado no sync: CPF/CNPJ ou número de conta de quem recebeu/enviou
    // bate com uma conta já mapeada (minha ou de um familiar) — sugestão
    // pré-preenchida pro seletor de transferência, a pessoa sempre pode trocar.
    matchedTransferCardId?: string
    matchedTransferMemberId?: string
    // Detectado no sync: parece ser a mesma transferência já lançada manualmente
    // antes (mesmo cartão + valor + data próxima, sem externalId ainda). Se
    // confirmado, só vincula em vez de criar uma transação nova (evita duplicar
    // uma movimentação que a pessoa já tinha registrado na mão).
    matchedManualTransactionId?: string
    matchedManualTransactionDescription?: string
    matchedManualTransactionDate?: string
    // PENDING: a transação existente é uma conta das pendências e esta linha
    // parece ser o pagamento dela — Sim dá baixa na pendência.
    matchedManualTransactionStatus?: 'PENDING' | 'PAID'
    duplicateDecision?: 'YES' | 'NO'
}

export interface ConfirmPendingResultDTO {
    createdCount: number
    settledCount: number
    // Vinculadas a uma transação manual já existente em vez de criar uma nova
    // (confirmação do match de duplicata).
    linkedCount: number
    skippedCount: number
    // externalId de cada linha que virou transação nova de fato — o frontend
    // usa isso pra saber quais linhas marcadas como "Transferência" devem
    // criar a ponta espelhada no outro cartão (mesmo padrão do import de OFX).
    createdExternalIds: string[]
    rowErrors: Array<{ pendingId: string; message: string }>
}

export interface IPluggyUseCase {
    getConnectionStatus(userId: string): Promise<PluggyConnectionStatusDTO>
    saveCredentials(userId: string, clientId: string, clientSecret: string): Promise<void>
    addItem(userId: string, pluggyItemId: string, syncFromDate?: string): Promise<PluggyItemStatusDTO>
    listAccounts(userId: string, itemId: string): Promise<PluggyAccountDTO[]>
    // `syncFromDate: null` limpa o corte (volta a puxar todo o histórico
    // disponível no próximo sync). `discardExistingBefore: true` também
    // apaga pendências já geradas por um sync anterior, datadas antes do
    // corte — não altera transações que já viraram de verdade.
    updateItemSyncFromDate(userId: string, itemId: string, syncFromDate: string | null, discardExistingBefore?: boolean): Promise<PluggyItemStatusDTO>
    mapAccount(userId: string, itemId: string, pluggyAccountId: string, cardId: string, paymentMethod?: 'CREDIT' | 'DEBIT'): Promise<void>
    // `auto`: sync disparado sozinho pelo front (ex: ao abrir o app) — nunca
    // falha com erro, só devolve `skipped` com o motivo.
    // `source: 'webhook'`: a Pluggy avisou que o banco atualizou — também
    // nunca lança, mas ignora o intervalo mínimo do automático (é dado novo).
    sync(userId: string, options?: { auto?: boolean; source?: 'webhook' }): Promise<SyncResultDTO | SyncSkippedDTO>
    // Token de 30 min pro widget Pluggy Connect, gerado com as credenciais da
    // própria pessoa (no plano gratuito, só o widget pode criar item).
    // Com `itemId` (id nosso), o token abre o widget em modo de atualização
    // daquele banco: é a reconexão quando a autorização cai ou vence.
    createConnectToken(userId: string, itemId?: string): Promise<{ accessToken: string }>
    // Desconecta de verdade: apaga o item na Pluggy da pessoa (para de ler os
    // dados) e aqui (contas ligadas, pendências e investimentos). Transações
    // já confirmadas ficam.
    removeItem(userId: string, itemId: string): Promise<void>
    // Exclusão da conta: apaga itens e webhook na Pluggy da pessoa, por
    // tentativa (nunca lança).
    releaseAtPluggy(userId: string): Promise<void>
    // Webhooks: consulta o item de novo na Pluggy e guarda a saúde dele.
    refreshItemHealth(userId: string, pluggyItemId: string): Promise<void>
    markItemDeleted(userId: string, pluggyItemId: string): Promise<void>
    // Webhooks `transactions/deleted` e `transactions/updated`: o banco
    // cancelou ou corrigiu lançamentos. Só mexe no que ainda está na revisão.
    handleBankTransactionsDeleted(userId: string, pluggyItemId: string, transactionIds: string[]): Promise<number>
    handleBankTransactionsUpdated(userId: string, pluggyItemId: string, transactionIds: string[]): Promise<number>
    listPending(userId: string): Promise<PluggyPendingRowDTO[]>
    updatePending(userId: string, pendingId: string, updates: { description?: string; categoryId?: string | null; include?: boolean; invoicePaymentDecision?: 'YES' | 'NO' | null; duplicateDecision?: 'YES' | 'NO' | null }): Promise<PluggyPendingRowDTO>
    confirmPending(userId: string, pendingIds: string[]): Promise<ConfirmPendingResultDTO>
    countPending(userId: string): Promise<number>
}
