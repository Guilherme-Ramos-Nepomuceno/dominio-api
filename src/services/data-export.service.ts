import { injectable, inject } from 'tsyringe'
import { Prisma } from '@prisma/client'
import { TOKENS } from '../containers/constants'
import { AppError } from '../errors/AppError'
import { IDataExportRepository } from '../types/protocols/data-export-repository.protocol'
import { DataExportDocument, IDataExportUseCase } from '../types/usecases/data-export.usecase'

export const DATA_EXPORT_FORMAT = 'dominio-export'
export const DATA_EXPORT_VERSION = 1

// Decimal do Prisma vira número e data vira texto ISO: o arquivo sai pronto
// para JSON e legível por qualquer pessoa ou planilha.
function plain(value: unknown): unknown {
    if (Prisma.Decimal.isDecimal(value)) return (value as Prisma.Decimal).toNumber()
    if (value instanceof Date) return value.toISOString()
    if (Array.isArray(value)) return value.map(plain)
    if (value === null || typeof value !== 'object') return value
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, plain(v)]))
}

// Exportação dos dados (LGPD, art. 18: acesso e portabilidade). PRD-002, 5.6.
@injectable()
export class DataExportService implements IDataExportUseCase {
    constructor(
        @inject(TOKENS.DataExportRepository)
        private dataExportRepository: IDataExportRepository,
    ) { }

    async export(userId: string, now: Date = new Date()): Promise<DataExportDocument> {
        const data = await this.dataExportRepository.collect(userId)
        if (!data) throw new AppError('Usuário não encontrado', 404)

        const isCouple = data.user.accountType === 'COUPLE'
        return plain({
            formato: DATA_EXPORT_FORMAT,
            versao: DATA_EXPORT_VERSION,
            geradoEm: now,
            sobre: isCouple
                ? 'Dados da conta do casal. Os dados pessoais de cada um ficam na exportação da própria conta.'
                : 'Todos os dados da sua conta no Domínio. A conta do casal, se houver, tem exportação própria. Senha e credenciais da Pluggy nunca entram neste arquivo.',
            conta: {
                id: data.user.id,
                nome: data.user.name,
                email: isCouple ? null : data.user.email,
                tipo: data.user.accountType,
                criadaEm: data.user.createdAt,
                atualizadaEm: data.user.updatedAt,
                pediuAvisoDaConexaoDiretaEm: data.user.bankDirectInterestAt,
            },
            configuracoes: data.settings,
            cartoesEContas: data.cards,
            categorias: data.categories,
            gruposDoPlano: data.categoryGroups,
            lancamentos: data.transactions,
            objetivos: data.goals,
            reservas: data.savingsGoals,
            avisosDasReservas: data.savingsAdjustments,
            planosDoMes: data.monthPlans,
            desejos: data.wishes,
            sobrasDaSemana: data.weekLeftoverSaves,
            regrasDeCategoria: data.categoryRules,
            categoriasDaPluggy: data.pluggyCategoryMap,
            lancamentosDoBancoDescartados: data.pluggyIgnoredTransactions,
            banco: data.pluggyConnection
                ? { conectadoEm: data.pluggyConnection.createdAt, itens: data.pluggyConnection.items }
                : null,
            casal: data.family
                ? { nome: data.family.name, divisao: data.family.coupleSplitMode, criadoEm: data.family.createdAt, acertos: data.family.settlements }
                : null,
            notificacoes: { aparelhos: data.pushSubscriptions, enviadas: data.notificationLogs },
            eventosDeUso: data.productEvents,
            assistente: { conexao: data.aiConnection, conversas: data.assistantConversations, appsConectados: data.mcpAccesses },
        }) as DataExportDocument
    }
}
