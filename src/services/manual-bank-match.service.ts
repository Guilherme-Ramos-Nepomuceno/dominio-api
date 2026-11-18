import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IBankSyncRepository } from '../types/protocols/bank-sync-repository.protocol'
import { ICardRepository } from '../types/protocols/card-repository.protocol'
import { IManualBankMatchUseCase, ManualBankMatchDTO } from '../types/usecases/manual-bank-match.usecase'
import { SERIES_AMOUNT_TOLERANCE, bankSeriesDismissKey, installmentSeriesKey, pairManualWithBank, sameInstallmentSeries } from '../utils/card-installments'

const DAY_MS = 24 * 60 * 60 * 1000
// Faturas olhadas: as que fecharam nos últimos ~4 meses em diante (inclui as
// futuras, onde ficam as parcelas lançadas à mão que ainda vão vir).
const LOOKBACK_DAYS = 120

// Cartão ligado ao banco: "esse lançamento à mão é a mesma compra que veio do
// banco?" (ver utils/card-installments.ts). Juntar deixa a compra do banco
// com o nome e a categoria da pessoa e apaga o lançamento à mão — a série de
// parcelas inteira dos dois lados, de uma vez: as parcelas que o banco ainda
// não mandou aparecem como previstas, pela série do banco.
@injectable()
export class ManualBankMatchService implements IManualBankMatchUseCase {
    constructor(
        @inject(TOKENS.BankSyncRepository)
        private repository: IBankSyncRepository,
        @inject(TOKENS.CardRepository)
        private cardRepository: ICardRepository,
    ) { }

    async listMatches(userId: string, cardId: string, now: Date = new Date()): Promise<ManualBankMatchDTO[]> {
        const card = await this.cardRepository.findById(cardId)
        if (!card || card.userId !== userId) throw new AppError('Cartão não encontrado', 404)
        if (!(await this.repository.cardHasBankCredit(cardId))) return []

        const manuals = await this.repository.findManualCardRows(cardId, new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS))
        if (manuals.length === 0) return []
        const banks = await this.repository.findBankRowsByInvoiceIds(cardId, Array.from(new Set(manuals.map((m) => m.invoiceId))))
        if (banks.length === 0) return []

        const manualById = new Map(manuals.map((m) => [m.id, m]))
        const bankById = new Map(banks.map((b) => [b.id, b]))
        return pairManualWithBank(manuals, banks).map(({ manualId, bankId }) => {
            const m = manualById.get(manualId)!
            const b = bankById.get(bankId)!
            return {
                manual: {
                    id: m.id,
                    description: m.description,
                    amount: m.amount,
                    date: m.date.toISOString(),
                    currentInstallment: m.currentInstallment ?? null,
                    installments: m.installments ?? null,
                },
                bank: { id: b.id, description: b.description, originalDescription: b.originalDescription, amount: b.amount, date: b.date.toISOString() },
            }
        })
    }

    async merge(userId: string, manualId: string, bankTransactionId: string) {
        const { manual, bank } = await this.loadPair(userId, manualId, bankTransactionId)

        const manualIds = manual.installments && manual.installments > 1
            ? await this.repository.findManualSeriesIds(userId, manual.parentId ?? manual.id)
            : [manual.id]
        if (!manualIds.includes(manual.id)) manualIds.push(manual.id)

        const bankText = bank.originalDescription ?? bank.description
        const bankIds = installmentSeriesKey(bankText)
            ? (await this.repository.findBankRowsByAmount(bank.cardId!, bank.amount - SERIES_AMOUNT_TOLERANCE, bank.amount + SERIES_AMOUNT_TOLERANCE))
                .filter((b) => sameInstallmentSeries({ text: b.originalDescription ?? b.description, amount: b.amount }, { text: bankText, amount: bank.amount }))
                .map((b) => b.id)
            : [bank.id]
        if (!bankIds.includes(bank.id)) bankIds.push(bank.id)

        await this.repository.mergeManualIntoBank(manualIds, bankIds, { description: manual.description, categoryId: manual.categoryId })
        return { merged: bankIds.length, removed: manualIds.length }
    }

    // "Não é": não sugere mais essa compra do banco (a série inteira dela)
    // pra nenhuma parcela dessa série lançada à mão.
    async dismiss(userId: string, manualId: string, bankTransactionId: string) {
        const { manual, bank } = await this.loadPair(userId, manualId, bankTransactionId)
        const manualIds = manual.installments && manual.installments > 1
            ? await this.repository.findManualSeriesIds(userId, manual.parentId ?? manual.id)
            : [manual.id]
        await this.repository.addDismissedMatch(manualIds.includes(manual.id) ? manualIds : [...manualIds, manual.id], bankSeriesDismissKey(bank))
    }

    private async loadPair(userId: string, manualId: string, bankTransactionId: string) {
        const [manual, bank] = await Promise.all([
            this.repository.findMergeCandidate(manualId),
            this.repository.findMergeCandidate(bankTransactionId),
        ])
        if (!manual || manual.userId !== userId) throw new AppError('Lançamento não encontrado', 404)
        if (!bank || bank.userId !== userId) throw new AppError('Compra do banco não encontrada', 404)
        if (manual.externalId) throw new AppError('Esse lançamento já veio do banco', 400)
        if (!bank.externalId) throw new AppError('Essa compra não veio do banco', 400)
        if (manual.status === 'CANCELLED') throw new AppError('Esse lançamento está cancelado', 400)
        if (!manual.cardId || manual.cardId !== bank.cardId) throw new AppError('Os dois lançamentos são de cartões diferentes', 400)
        if (manual.type !== 'EXPENSE' || bank.type !== 'EXPENSE') throw new AppError('Só compras no cartão podem ser juntadas', 400)
        return { manual, bank }
    }
}
