import { injectable, inject } from 'tsyringe'
import { Invoice } from '@prisma/client'
import { IInvoiceRepository } from '../types/protocols/invoice-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { ITransactionRepository, TransactionWithDetails } from '../types/protocols/transaction-repository.protocol'
import { IInvoiceUseCase, UpdateInvoiceDTO, InvoiceCard } from '../types/usecases/invoice.usecase'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { getBankInvoiceDefaults } from '../utils/bank-invoice-defaults'
import { IPluggyBankSyncUseCase, InvoiceBankSummaryDTO } from '../types/usecases/pluggy-bank-sync.usecase'
import { container } from 'tsyringe'
import { ProjectedInstallment } from '../utils/card-installments'

function addMonth(year: number, month: number): { year: number; month: number } {
    month += 1
    if (month > 12) {
        month = 1
        year += 1
    }
    return { year, month }
}

function subMonth(year: number, month: number): { year: number; month: number } {
    month -= 1
    if (month < 1) {
        month = 12
        year -= 1
    }
    return { year, month }
}

@injectable()
export class InvoiceService implements IInvoiceUseCase {
    constructor(
        @inject(TOKENS.InvoiceRepository)
        private invoiceRepository: IInvoiceRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
    ) { }

    // Resolvido sob demanda (não no construtor): o serviço de sync do banco
    // depende deste aqui, injetar de volta criaria um ciclo.
    private bankSync(): IPluggyBankSyncUseCase | null {
        try {
            return container.resolve<IPluggyBankSyncUseCase>(TOKENS.PluggyBankSyncService)
        } catch {
            return null
        }
    }

    // Fatura + o que o banco diz dela (total, quitação) e a conta "registrado
    // / aguardando revisão / não registrado". `bank` nulo = fatura sem vínculo.
    async getInvoiceWithBank(userId: string, cardId: string, year: number, month: number): Promise<Invoice & { bank: InvoiceBankSummaryDTO | null; projectedInstallments: ProjectedInstallment[] }> {
        const invoice = await this.getOrCreateInvoice(userId, cardId, year, month)
        const bankSync = this.bankSync()
        const bank = (await bankSync?.getInvoiceBankSummary(invoice)) ?? null
        // Fatura que o banco já fechou tem o total dele; previsão só nas abertas.
        const projectedInstallments = bank ? [] : ((await bankSync?.getProjectedInstallments(cardId, year, month)) ?? [])
        return { ...invoice, bank, projectedInstallments }
    }

    private async assertNotBankLinked(cardId: string) {
        if (await this.bankSync()?.cardHasBankCredit(cardId)) {
            throw new AppError('Esse cartão está vinculado ao banco — faturas e datas vêm de lá', 400)
        }
    }

    // Cria a fatura sob demanda (na primeira vez que é referenciada), com as
    // datas calculadas a partir do padrão do cartão — se o cartão não tiver um
    // padrão definido (cartão antigo, antes dessa feature), usa o padrão do
    // banco só como fallback nesse momento pontual.
    async getOrCreateInvoice(userId: string, cardId: string, year: number, month: number): Promise<Invoice> {
        const card = await this.cardRepository.findById(cardId)
        if (!card || card.userId !== userId) throw new AppError('Cartão não encontrado', 404)
        if (!card.hasCredit) throw new AppError('Esse cartão não tem fatura de crédito', 400)

        return this.getOrCreateInvoiceForCard(card, year, month)
    }

    async getOrCreateInvoicesForCards(cards: InvoiceCard[], year: number, month: number): Promise<Map<string, Invoice>> {
        const result = new Map<string, Invoice>()
        if (cards.length === 0) return result
        const existing = await this.invoiceRepository.findByCardsAndMonth(cards.map((c) => c.id), year, month)
        for (const invoice of existing) result.set(invoice.cardId, invoice)
        const missing = cards.filter((c) => !result.has(c.id))
        const created = await Promise.all(missing.map((card) => this.getOrCreateInvoiceForCard(card, year, month)))
        for (const invoice of created) result.set(invoice.cardId, invoice)
        return result
    }

    private async getOrCreateInvoiceForCard(card: { id: string; bankName: string; closingDate: number | null; dueDate: number | null }, year: number, month: number): Promise<Invoice> {
        const existing = await this.invoiceRepository.findByCardAndMonth(card.id, year, month)
        if (existing) return existing

        const fallback = getBankInvoiceDefaults(card.bankName)
        const closingDay = card.closingDate ?? fallback.closingDate
        const dueDay = card.dueDate ?? fallback.dueDate

        const closingDate = new Date(year, month - 1, closingDay)
        // Se o vencimento cai num dia numericamente menor ou igual ao fechamento,
        // é porque o vencimento é no mês seguinte ao fechamento (ex: fecha dia 25,
        // vence dia 5 do mês depois).
        const dueDate = dueDay > closingDay
            ? new Date(year, month - 1, dueDay)
            : new Date(year, month, dueDay)

        try {
            return await this.invoiceRepository.create({ cardId: card.id, year, month, closingDate, dueDate })
        } catch {
            // Corrida: outra chamada criou a mesma fatura entre o find e o create.
            const created = await this.invoiceRepository.findByCardAndMonth(card.id, year, month)
            if (created) return created
            throw new AppError('Não foi possível gerar a fatura', 500)
        }
    }

    // Dado o cartão e a data de uma transação, resolve em qual fatura ela cai —
    // considerando o fechamento REAL daquela fatura específica (que pode já ter
    // sido editado manualmente), não só o padrão do cartão.
    async resolveInvoiceIdForDate(cardId: string, date: Date): Promise<string | undefined> {
        return (await this.resolveInvoiceForDate(cardId, date))?.id
    }

    async resolveInvoiceForDate(cardId: string, date: Date): Promise<Invoice | undefined> {
        const card = await this.cardRepository.findById(cardId)
        if (!card || !card.hasCredit) return undefined

        const year = date.getFullYear()
        const month = date.getMonth() + 1
        let invoice = await this.getOrCreateInvoiceForCard(card, year, month)

        if (date >= invoice.closingDate) {
            const next = addMonth(year, month)
            invoice = await this.getOrCreateInvoiceForCard(card, next.year, next.month)
        }

        return invoice
    }

    // Edita o fechamento/vencimento de UMA fatura específica (ex: "esse mês
    // fechou um dia depois") — não altera o padrão do cartão nem outras faturas.
    async updateInvoice(userId: string, cardId: string, year: number, month: number, data: UpdateInvoiceDTO): Promise<Invoice> {
        const card = await this.cardRepository.findById(cardId)
        if (!card || card.userId !== userId) throw new AppError('Cartão não encontrado', 404)

        await this.assertNotBankLinked(cardId)
        const invoice = await this.getOrCreateInvoiceForCard(card, year, month)

        const update: { closingDate?: Date; dueDate?: Date } = {}
        if (data.closingDate) update.closingDate = new Date(data.closingDate)
        if (data.dueDate) update.dueDate = new Date(data.dueDate)

        return this.invoiceRepository.update(invoice.id, update)
    }

    // Move uma transação para a fatura seguinte/anterior do mesmo cartão —
    // resolve qualquer discrepância de 1 dia na hora, sem precisar editar a
    // fatura inteira.
    async moveTransactionInvoice(userId: string, transactionId: string, direction: 'next' | 'previous'): Promise<TransactionWithDetails> {
        const transaction = await this.transactionRepository.findById(transactionId)
        if (!transaction || transaction.userId !== userId) throw new AppError('Transação não encontrada', 404)
        if (!transaction.cardId) throw new AppError('Essa transação não está vinculada a um cartão', 400)

        const card = await this.cardRepository.findById(transaction.cardId)
        if (!card || !card.hasCredit) throw new AppError('Essa transação não pertence a uma fatura de crédito', 400)
        await this.assertNotBankLinked(card.id)

        const currentInvoiceId = transaction.invoiceId ?? await this.resolveInvoiceIdForDate(transaction.cardId, new Date(transaction.date))
        const currentInvoice = currentInvoiceId ? await this.invoiceRepository.findById(currentInvoiceId) : null
        if (!currentInvoice) throw new AppError('Não foi possível localizar a fatura atual desta transação', 500)

        const adjacent = direction === 'next'
            ? addMonth(currentInvoice.year, currentInvoice.month)
            : subMonth(currentInvoice.year, currentInvoice.month)

        const targetInvoice = await this.getOrCreateInvoiceForCard(card, adjacent.year, adjacent.month)

        return this.transactionRepository.update(transactionId, { invoiceId: targetInvoice.id })
    }
}
