import { Card } from '@prisma/client'
import { CardWithSavings } from '../protocols/card-repository.protocol'
import { CardBankDTO, OpenInvoiceDTO } from './pluggy-bank-sync.usecase'

export interface CreateCardDTO {
    name: string
    bankName: string
    lastDigits: string
    hasCredit: boolean
    hasDebit: boolean
    kind?: 'CARD' | 'CHECKING' | 'SAVINGS'
    color: string
    limit?: number
    dueDate?: number
    closingDate?: number
}

export interface CardResponse extends CardWithSavings {
    spentAmount: number
    calculatedBalance: number
    investmentTotal: number
    // Presente quando o cartão/conta está vinculado à Pluggy e já sincronizou.
    bank: CardBankDTO | null
    // Cartão de crédito: a fatura aberta (o que vai pagar no próximo vencimento).
    openInvoice: OpenInvoiceDTO | null
}

export interface ICardUseCase {
    create(userId: string, data: CreateCardDTO): Promise<Card>
    findAll(userId: string): Promise<CardResponse[]>
    findById(userId: string, id: string): Promise<CardWithSavings>
    update(userId: string, id: string, data: Partial<CreateCardDTO>): Promise<Card>
    delete(userId: string, id: string): Promise<Card>
    merge(userId: string, primaryId: string, secondaryId: string): Promise<Card>
}
