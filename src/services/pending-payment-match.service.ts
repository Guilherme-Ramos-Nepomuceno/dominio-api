import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { ITransactionRepository } from '../types/protocols/transaction-repository.protocol'
import { IPendingPaymentMatchUseCase, PendingPaymentMatchDTO } from '../types/usecases/pending-payment-match.usecase'
import { PAYMENT_MATCH_WINDOW_DAYS, pairPendingPayments } from '../utils/pending-payment-match'

const DAY_MS = 24 * 60 * 60 * 1000
// Pendências olhadas na tela: as vencidas há até ~4 meses e as que vencem
// nos próximos dias (conta paga adiantada).
const LOOKBACK_DAYS = 120
const LOOKAHEAD_DAYS = 10

// Tela de pendentes: "parece que você já pagou isso" — pendência em aberto
// que tem, no banco, um lançamento que é o pagamento dela (ver
// utils/pending-payment-match.ts). Sempre sugestão: a baixa só acontece
// quando a pessoa confirma.
@injectable()
export class PendingPaymentMatchService implements IPendingPaymentMatchUseCase {
    constructor(
        @inject(TOKENS.TransactionRepository)
        private transactionRepository: ITransactionRepository,
    ) { }

    async listMatches(userId: string, now: Date = new Date()): Promise<PendingPaymentMatchDTO[]> {
        const from = new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS)
        const to = new Date(now.getTime() + LOOKAHEAD_DAYS * DAY_MS)
        const pendings = await this.transactionRepository.findPendingBillsForMatching(userId, from, to)
        if (pendings.length === 0) return []

        const window = PAYMENT_MATCH_WINDOW_DAYS * DAY_MS
        const payments = await this.transactionRepository.findBankPaymentCandidates(
            userId,
            new Date(from.getTime() - window),
            new Date(to.getTime() + window),
        )
        if (payments.length === 0) return []

        const dismissed = new Set(pendings.flatMap((p) => p.dismissedPaymentMatchIds.map((txId) => `${p.id}:${txId}`)))
        const byId = new Map(payments.map((p) => [p.id, p]))
        return pairPendingPayments(pendings, payments, dismissed).map(({ pendingId, paymentId }) => {
            const tx = byId.get(paymentId)!
            return {
                pendingId,
                transaction: {
                    id: tx.id,
                    description: tx.description,
                    originalDescription: tx.originalDescription,
                    amount: tx.amount,
                    date: tx.date.toISOString(),
                    cardId: tx.cardId,
                    cardName: tx.cardName,
                },
            }
        })
    }

    // "É esse": a pendência fica paga com a data, o valor e a conta do banco,
    // e o lançamento do banco some (vira a própria pendência) — sem gasto
    // duplicado. Nome, categoria e recorrência da pendência continuam.
    async settle(userId: string, pendingId: string, transactionId: string): Promise<void> {
        const [pending, tx] = await Promise.all([
            this.transactionRepository.findById(pendingId),
            this.transactionRepository.findById(transactionId),
        ])
        if (!pending || pending.userId !== userId) throw new AppError('Pendência não encontrada', 404)
        if (!tx || tx.userId !== userId) throw new AppError('Lançamento do banco não encontrado', 404)
        if (pending.status !== 'PENDING') throw new AppError('Essa pendência já não está em aberto', 400)
        if (tx.status !== 'PAID' || !tx.externalId) throw new AppError('Esse lançamento não veio do banco', 400)
        if (tx.type !== pending.type) throw new AppError('Pagamento e pendência são de tipos diferentes', 400)

        await this.transactionRepository.settlePendingWithBankTransaction(pendingId, transactionId, {
            amount: Number(tx.amount),
            date: tx.date,
            cardId: tx.cardId,
            paymentMethod: tx.paymentMethod,
            externalId: tx.externalId,
            originalDescription: tx.originalDescription ?? tx.description,
            // Pendência sem categoria herda a que a pessoa deu ao lançamento.
            categoryId: !pending.categoryId && tx.categoryId ? tx.categoryId : undefined,
        })
    }

    async dismiss(userId: string, pendingId: string, transactionId: string): Promise<void> {
        const pending = await this.transactionRepository.findById(pendingId)
        if (!pending || pending.userId !== userId) throw new AppError('Pendência não encontrada', 404)
        if (pending.dismissedPaymentMatchIds?.includes(transactionId)) return
        await this.transactionRepository.addDismissedPaymentMatch(pendingId, transactionId)
    }
}
