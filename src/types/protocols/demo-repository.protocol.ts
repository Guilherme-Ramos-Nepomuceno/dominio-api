import { DemoAccount, DemoData } from '../../utils/demo-data'
import { SessionUser } from '../usecases/auth.usecase'

export interface DemoAccountIds {
    userIds: Record<DemoAccount, string>
    // Id da categoria de despesa com esse nome na conta (para montar o plano).
    categoryId(account: DemoAccount, name: string): string
}

export interface IDemoRepository {
    // Contas demo pessoais criadas desde `since` (base do teto global).
    countLiveSince(since: Date): Promise<number>
    create(data: DemoData): Promise<DemoAccountIds>
    findSessionUser(userId: string): Promise<SessionUser>
}
