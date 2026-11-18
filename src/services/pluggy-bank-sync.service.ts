import { injectable, inject } from 'tsyringe'
import { PluggyClient } from 'pluggy-sdk'
import { TOKENS } from '../containers/constants'
import { IBankSyncRepository, BankMappingSummary } from '../types/protocols/bank-sync-repository.protocol'
import { IInvoiceUseCase } from '../types/usecases/invoice.usecase'
import {
    BankSyncAccountResult,
    BankSyncMapping,
    CardBankDTO,
    InvoiceBankSummaryDTO,
    IPluggyBankSyncUseCase,
    OpenInvoiceDTO,
} from '../types/usecases/pluggy-bank-sync.usecase'
import { pluggyAmountInAccountCurrency } from '../utils/pluggy-amount'
import { projectInstallments, type ProjectedInstallment } from '../utils/card-installments'
import { BankBill, assignBillMonths, bankDateToLocal, billClosingDate, billPaidAmount, latestBillDays, paidBillIds } from '../utils/pluggy-bills'

// Depois da primeira reconciliação (histórico inteiro), cada sync revisita só
// essa janela — cobre o ciclo aberto + a fatura que acabou de fechar (é no
// fechamento que a Pluggy passa a mandar o `billId` da compra).
const RECONCILE_WINDOW_DAYS = 75
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_BILL_PAGES = 20
// A última parcela que chegou de cada compra está na fatura aberta ou na que
// acabou de fechar — meio ano de folga basta pra achar todas.
const PROJECTION_LOOKBACK_DAYS = 180

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v))
const round2 = (n: number) => Math.round(n * 100) / 100
const localDateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Sincroniza com o banco tudo que é "quanto eu tenho / quanto eu devo":
// saldo da conta, limite do cartão, faturas fechadas e quitação. Os registros
// (Transaction) só são tocados pra (1) ir pra fatura certa, (2) corrigir valor
// em moeda estrangeira gravado sem conversão e (3) sair de pendente quando o
// banco diz que a fatura foi paga. Categoria, descrição etc. nunca mudam aqui.
@injectable()
export class PluggyBankSyncService implements IPluggyBankSyncUseCase {
    constructor(
        @inject(TOKENS.BankSyncRepository)
        private repository: IBankSyncRepository,
        @inject(TOKENS.InvoiceService)
        private invoiceService: IInvoiceUseCase,
    ) { }

    async syncAccount(userId: string, mapping: BankSyncMapping, client: PluggyClient, now: Date = new Date()): Promise<BankSyncAccountResult> {
        const account: any = await client.fetchAccount(mapping.pluggyAccountId)
        const credit = account?.creditData ?? null

        await this.repository.updateMappingSnapshot(mapping.id, {
            accountType: account.type,
            bankBalance: num(account.balance),
            creditLimit: num(credit?.creditLimit),
            availableCreditLimit: num(credit?.availableCreditLimit),
            minimumPayment: num(credit?.minimumPayment),
            balanceDueDate: credit?.balanceDueDate ? bankDateToLocal(credit.balanceDueDate) : null,
            bankSyncedAt: now,
        })

        const result: BankSyncAccountResult = { accountType: account.type, invoicesUpserted: 0, transactionsMoved: 0, amountsFixed: 0 }
        if (account.type !== 'CREDIT') return result

        const bills = await this.fetchAllBills(client, mapping.pluggyAccountId)

        // Cadastro do cartão sempre igual ao banco.
        const days = latestBillDays(bills)
        const fallbackDueDay = credit?.balanceDueDate ? bankDateToLocal(credit.balanceDueDate).getDate() : null
        await this.repository.updateCardFromBank(mapping.cardId, {
            limit: num(credit?.creditLimit) ?? undefined,
            closingDate: days?.closingDay ?? undefined,
            dueDate: days?.dueDay ?? fallbackDueDay ?? undefined,
        })

        const months = assignBillMonths(bills)
        const paid = paidBillIds(bills, now)
        for (const bill of bills) {
            const slot = months.get(bill.id)!
            await this.repository.upsertBankInvoice({
                cardId: mapping.cardId,
                year: slot.year,
                month: slot.month,
                pluggyBillId: bill.id,
                closingDate: billClosingDate(bill),
                dueDate: bankDateToLocal(bill.dueDate),
                bankTotal: round2(Number(bill.totalAmount)),
                bankPaidAmount: round2(billPaidAmount(bill)),
                bankMinimumPayment: num(bill.minimumPaymentAmount),
                bankPaid: paid.has(bill.id),
                bankSyncedAt: now,
            })
            result.invoicesUpserted++
        }

        const reconciled = await this.reconcileTransactions(userId, mapping, client, now)
        result.transactionsMoved = reconciled.moved
        result.amountsFixed = reconciled.fixed
        return result
    }

    private async fetchAllBills(client: PluggyClient, accountId: string): Promise<BankBill[]> {
        const bills: BankBill[] = []
        for (let page = 1; page <= MAX_BILL_PAGES; page++) {
            const response: any = await client.fetchCreditCardBills(accountId, { page })
            bills.push(...((response?.results ?? []) as BankBill[]))
            if (!response?.totalPages || page >= response.totalPages) break
        }
        return bills
    }

    private async reconcileTransactions(userId: string, mapping: BankSyncMapping, client: PluggyClient, now: Date) {
        let dateFrom: Date
        if (mapping.invoicesReconciledAt) {
            dateFrom = new Date(now.getTime() - RECONCILE_WINDOW_DAYS * DAY_MS)
        } else {
            const oldest = await this.repository.findOldestTransactionDate(userId, mapping.cardId)
            dateFrom = oldest ?? new Date(now.getTime() - RECONCILE_WINDOW_DAYS * DAY_MS)
        }

        const pluggyTransactions: any[] = await client.fetchAllTransactions(mapping.pluggyAccountId, { dateFrom: dateFrom.toISOString().slice(0, 10) })
        const byExternalId = new Map(pluggyTransactions.map((t) => [t.id as string, t]))
        const local = await this.repository.findTransactionsByExternalIds(userId, Array.from(byExternalId.keys()))

        const billIds = Array.from(new Set(pluggyTransactions.map((t) => t.creditCardMetadata?.billId).filter(Boolean))) as string[]
        const invoiceByBill = await this.repository.findInvoiceIdsByBillIds(billIds)

        let moved = 0
        let fixed = 0
        for (const tx of local) {
            // Registro movido pra outro cartão pela pessoa (juntar cartões etc.):
            // não é mais desta conta, não mexe.
            if (tx.cardId !== mapping.cardId) continue
            const pt = byExternalId.get(tx.externalId)
            const update: { invoiceId?: string | null; amount?: number } = {}

            // Compra em moeda estrangeira gravada pelo valor original (antes da
            // correção de conversão) — ex: CLP 52.470 salvo como R$ 52.470.
            const isForeign = typeof pt.currencyCode === 'string' && pt.currencyCode.toUpperCase() !== 'BRL'
            if (isForeign) {
                const expected = round2(Math.abs(pluggyAmountInAccountCurrency(pt)))
                const raw = round2(Math.abs(Number(pt.amount)))
                if (Math.abs(tx.amount - raw) < 0.01 && Math.abs(tx.amount - expected) >= 0.01) {
                    update.amount = expected
                    fixed++
                }
            }

            const billId: string | undefined = pt.creditCardMetadata?.billId
            const target = billId && invoiceByBill.has(billId)
                ? invoiceByBill.get(billId)!
                : await this.invoiceService.resolveInvoiceIdForDate(mapping.cardId, new Date(tx.date))
            if (target && target !== tx.invoiceId) {
                update.invoiceId = target
                moved++
            }

            if (Object.keys(update).length > 0) await this.repository.updateTransaction(tx.id, update)
        }

        if (!mapping.invoicesReconciledAt) await this.repository.markMappingReconciled(mapping.id, now)
        return { moved, fixed }
    }

    // Logo depois de confirmar a fila da Pluggy: põe cada compra recém-criada
    // na fatura do banco que veio com ela (sem esperar o próximo sync).
    async assignBillInvoices(userId: string, entries: Array<{ externalId: string; pluggyBillId: string | null }>) {
        const withBill = entries.filter((e) => e.pluggyBillId)
        if (withBill.length === 0) return
        const invoiceByBill = await this.repository.findInvoiceIdsByBillIds(Array.from(new Set(withBill.map((e) => e.pluggyBillId!))))
        if (invoiceByBill.size === 0) return
        const billByExternal = new Map(withBill.map((e) => [e.externalId, e.pluggyBillId!]))
        const local = await this.repository.findTransactionsByExternalIds(userId, Array.from(billByExternal.keys()))
        for (const tx of local) {
            const target = invoiceByBill.get(billByExternal.get(tx.externalId)!)
            if (target && target !== tx.invoiceId) await this.repository.updateTransaction(tx.id, { invoiceId: target })
        }
    }

    async settlePaidInvoices(userId: string) {
        return this.repository.settlePaidInvoices(userId)
    }

    async getCardBankData(cardIds: string[]) {
        return (await this.getCardsBankInfo(cardIds)).byCard
    }

    // Dados do banco por cartão + quais cartões têm crédito ligado ao banco
    // (mesmo critério de cardHasBankCredit), saindo da MESMA consulta — a
    // tela de cartões fazia uma consulta extra por cartão só pra saber isso.
    async getCardsBankInfo(cardIds: string[]): Promise<{ byCard: Map<string, CardBankDTO>; bankCreditCardIds: Set<string> }> {
        const summaries = await this.repository.findMappingSummariesByCardIds(cardIds)
        const bankCreditCardIds = new Set(
            summaries.filter((s) => s.paymentMethod === 'CREDIT' || s.accountType === 'CREDIT').map((s) => s.cardId),
        )
        return { byCard: this.toCardBankData(summaries), bankCreditCardIds }
    }

    private toCardBankData(summaries: BankMappingSummary[]) {
        const result = new Map<string, CardBankDTO>()
        for (const s of summaries) {
            if (!s.bankSyncedAt || s.accountType === null) continue
            const entry = result.get(s.cardId) ?? { account: null, credit: null }
            const syncedAt = s.bankSyncedAt.toISOString()
            if (s.accountType === 'CREDIT') {
                entry.credit = {
                    used: s.bankBalance ?? 0,
                    limit: s.creditLimit,
                    available: s.availableCreditLimit,
                    minimumPayment: s.minimumPayment,
                    // Data pura (AAAA-MM-DD): ISO com hora faria o dia andar pra
                    // trás no navegador, dependendo do fuso do servidor.
                    dueDate: s.balanceDueDate ? localDateKey(s.balanceDueDate) : null,
                    syncedAt,
                }
            } else {
                // Duas contas (corrente + poupança) no mesmo cartão: soma.
                entry.account = {
                    balance: round2((entry.account?.balance ?? 0) + (s.bankBalance ?? 0)),
                    syncedAt,
                }
            }
            result.set(s.cardId, entry)
        }
        return result
    }

    async getInvoiceBankSummary(invoice: { id: string; pluggyBillId: string | null; bankTotal: unknown; bankPaidAmount: unknown; bankMinimumPayment: unknown; bankPaid: boolean; bankSyncedAt: Date | null }): Promise<InvoiceBankSummaryDTO | null> {
        if (!invoice.pluggyBillId || invoice.bankTotal === null || invoice.bankTotal === undefined) return null
        const total = Number(invoice.bankTotal)
        const registered = round2(await this.repository.sumRegisteredByInvoiceId(invoice.id))
        const awaitingReview = round2(await this.repository.sumPendingByBillId(invoice.pluggyBillId))
        return {
            total,
            paidAmount: Number(invoice.bankPaidAmount ?? 0),
            minimumPayment: num(invoice.bankMinimumPayment),
            paid: invoice.bankPaid,
            syncedAt: invoice.bankSyncedAt?.toISOString() ?? null,
            registered,
            awaitingReview,
            unregistered: round2(total - registered - awaitingReview),
        }
    }

    async cardHasBankCredit(cardId: string) {
        return this.repository.cardHasBankCredit(cardId)
    }

    // Fatura aberta = a que recebe uma compra feita hoje. Ligado ao banco: só
    // conta o que veio do banco (registrado + fila de revisão do ciclo); o que
    // foi lançado à mão fica de fora e é informado à parte.
    async getOpenInvoice(cardId: string, bankLinked: boolean, now: Date = new Date()): Promise<OpenInvoiceDTO | null> {
        const invoice = await this.invoiceService.resolveInvoiceForDate(cardId, now)
        if (!invoice) return null

        // As quatro somas são independentes: em paralelo, uma ida ao banco no
        // lugar de quatro em fila.
        const cycleStart = new Date(invoice.closingDate)
        cycleStart.setMonth(cycleStart.getMonth() - 1)
        const [registeredRaw, manualRaw, awaitingRaw, projectedRows] = await Promise.all([
            this.repository.sumRegisteredByInvoiceId(invoice.id),
            this.repository.sumManualByInvoiceId(invoice.id),
            bankLinked ? this.repository.sumPendingForOpenCycle(cardId, invoice.pluggyBillId, cycleStart) : Promise.resolve(0),
            bankLinked ? this.projectFor(cardId, invoice.year, invoice.month, invoice, now) : Promise.resolve([]),
        ])
        const registered = round2(registeredRaw)
        const manual = round2(manualRaw)
        const awaitingReview = round2(awaitingRaw)
        const projected = bankLinked ? round2(projectedRows.reduce((sum, p) => sum + p.amount, 0)) : 0

        return {
            year: invoice.year,
            month: invoice.month,
            closingDate: localDateKey(invoice.closingDate),
            dueDate: localDateKey(invoice.dueDate),
            total: round2(registered + awaitingReview + projected + (bankLinked ? 0 : manual)),
            registered: bankLinked ? registered : round2(registered + manual),
            awaitingReview,
            manualExcluded: bankLinked ? manual : 0,
            projected,
        }
    }

    async getProjectedInstallments(cardId: string, year: number, month: number, now: Date = new Date()): Promise<ProjectedInstallment[]> {
        if (!(await this.repository.cardHasBankCredit(cardId))) return []
        const open = await this.invoiceService.resolveInvoiceForDate(cardId, now)
        if (!open) return []
        return this.projectFor(cardId, year, month, open, now)
    }

    private async projectFor(cardId: string, year: number, month: number, open: { year: number; month: number }, now: Date) {
        const rows = await this.repository.findBankCardRows(cardId, new Date(now.getTime() - PROJECTION_LOOKBACK_DAYS * DAY_MS))
        return projectInstallments(rows, { year, month }, { year: open.year, month: open.month })
    }
}
