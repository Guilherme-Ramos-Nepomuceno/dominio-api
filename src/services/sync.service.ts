import { injectable } from 'tsyringe'
import { prisma } from '../config/prisma'
import { AppError } from '../errors/AppError'
import { ISyncUseCase, SyncMutation, SyncResponse } from '../types/usecases/sync.usecase'

@injectable()
export class SyncService implements ISyncUseCase {
    async bulkSync(userId: string, mutations: SyncMutation[]): Promise<SyncResponse> {
        if (!Array.isArray(mutations) || mutations.length === 0) {
            throw new AppError('Lista de mutações vazia', 400)
        }

        const results = await prisma.$transaction(async (tx) => {
            const processed: any[] = []

            for (const mutation of mutations) {
                const { entity, action, data, id } = mutation

                const model = this.getModel(tx, entity)
                if (!model) {
                    processed.push({ entity, action, error: `Entidade '${entity}' não reconhecida` })
                    continue
                }

                try {
                    if (action === 'create') {
                        const result = await (model as any).create({ data: { ...data, userId } })
                        processed.push({ entity, action, id: result.id, success: true })
                    } else if (action === 'update' && id) {
                        const result = await (model as any).update({ where: { id }, data })
                        processed.push({ entity, action, id: result.id, success: true })
                    } else if (action === 'delete' && id) {
                        await (model as any).delete({ where: { id } })
                        processed.push({ entity, action, id, success: true })
                    } else {
                        processed.push({ entity, action, error: 'Ação inválida ou ID ausente' })
                    }
                } catch (error: any) {
                    processed.push({ entity, action, id, error: error.message })
                }
            }

            return processed
        })

        return { processed: results.length, results }
    }

    private getModel(tx: any, entity: string) {
        const models: Record<string, any> = {
            transaction: tx.transaction,
            card: tx.card,
            category: tx.category,
            goal: tx.goal,
            savingsGoal: tx.savingsGoal,
            setting: tx.setting,
        }
        return models[entity] || null
    }
}
