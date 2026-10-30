import { CategorizedBy } from '@prisma/client'

export interface ImportPreviewRowDTO {
    externalId: string
    date: string
    amount: number
    type: 'INCOME' | 'EXPENSE'
    originalDescription: string
    suggestedDescription: string
    suggestedCategoryId: string | null
    isDuplicate: boolean
    // Detectado a partir de um sufixo "N/M" no texto (ex: "Loja X 03/12") —
    // ausente quando a descrição não parece ser uma compra parcelada.
    installments?: number
    currentInstallment?: number
    // Pendência em aberto (mesmo cartão/conta e mês) cujo nome bate com essa
    // descrição do extrato — ex: recorrência do "Wellhub" pré-cadastrada. Se o
    // usuário confirmar, essa pendência é dada como paga em vez de criar uma
    // transação nova.
    pendingMatch: { id: string; description: string; amount: number } | null
}

export interface ConfirmImportRowDTO {
    externalId: string
    date: string
    amount: number
    type: 'INCOME' | 'EXPENSE'
    originalDescription: string
    description: string
    // Ausente quando `settlePendingId` está presente — nesse caso a categoria
    // já cadastrada na pendência é mantida, não é escolhida de novo. Também
    // pode faltar numa linha nova: vira lançamento sem categoria (caixa de
    // entrada) em vez de bloquear o lote.
    categoryId?: string | null
    // Uso interno (não vem do body): de onde veio a categoria quando foi uma
    // sugestão automática aceita (ex: fila da Pluggy). Ausente = MANUAL.
    categorizedBy?: CategorizedBy
    installments?: number
    currentInstallment?: number
    // Id da pendência a dar baixa (em vez de criar uma transação nova) quando o
    // usuário confirma que esse lançamento do extrato é a mesma conta.
    settlePendingId?: string
}

export interface ConfirmImportResult {
    createdCount: number
    settledCount: number
    skippedCount: number
    // externalId de cada linha que virou transação nova de fato (não
    // conciliada com pendência, não pulada por já existir) — usado pelo
    // front pra saber quais linhas marcadas como "Transferência" devem
    // criar a ponta espelhada no outro cartão.
    createdExternalIds: string[]
    // Linhas com algum problema (pendência inválida,
    // corrida rara de duplicata) — se não estiver vazio, NADA foi salvo
    // (nem criado, nem conciliado): o lote inteiro é tudo ou nada, pra não
    // importar pela metade e deixar o resto perdido silenciosamente.
    rowErrors: Array<{ externalId: string; message: string }>
}

export interface ITransactionImportUseCase {
    preview(userId: string, cardId: string, paymentMethod: 'CREDIT' | 'DEBIT' | undefined, fileBuffer: Buffer): Promise<ImportPreviewRowDTO[]>
    confirm(userId: string, cardId: string, paymentMethod: 'CREDIT' | 'DEBIT' | undefined, rows: ConfirmImportRowDTO[]): Promise<ConfirmImportResult>
}
