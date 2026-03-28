import { Card } from '@prisma/client'
import { CardWithSavings } from '../protocols/card-repository.protocol'

export interface CreateCardDTO {
    name: string
    bankName: string
    lastDigits: string
    type: 'CREDIT' | 'DEBIT'
    color: string
    limit?: number
    dueDate?: number
}

export interface CardResponse extends CardWithSavings {
    spentAmount: number
    calculatedBalance: number
}

export interface ICardUseCase {
    create(userId: string, data: CreateCardDTO): Promise<Card>
    findAll(userId: string): Promise<CardResponse[]>
    findById(userId: string, id: string): Promise<CardWithSavings>
    update(userId: string, id: string, data: Partial<CreateCardDTO>): Promise<Card>
    delete(userId: string, id: string): Promise<Card>
}
