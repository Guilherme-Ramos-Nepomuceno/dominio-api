import { injectable, inject } from 'tsyringe'
import { TOKENS } from '../containers/constants'
import { IPushRepository } from '../types/protocols/push-repository.protocol'
import { ISettingRepository } from '../types/protocols/setting-repository.protocol'
import { IUserRepository } from '../types/protocols/user-repository.protocol'
import { IPlanRepository } from '../types/protocols/plan-repository.protocol'
import { IPlanUseCase, WeekDTO } from '../types/usecases/plan.usecase'
import { INotificationUseCase, IPushSender, IPushUseCase, NotificationRunResult, PushPayload } from '../types/usecases/push.usecase'
import { normalizeNotificationPrefs } from '../utils/notification-prefs'
import { getPeriodKeyForDate, getPlanPeriod, todayInSaoPaulo, addDays, daysInclusive, parseISODate, toISODate, TIME_ZONE } from '../utils/plan-period'
import { IPluggyRepository } from '../types/protocols/pluggy-repository.protocol'
import { BANK_CONNECTION_KIND, BANK_CONSENT_KIND, healthNotice } from '../utils/pluggy-item-health'

// Aviso de lançamentos do banco: no máximo um por dia, e fora do teto semanal
// dos avisos do plano — é informação que a pessoa pediu ao conectar o banco,
// não um empurrão nosso.
export const BANK_TRANSACTIONS_KIND = 'BANK_TRANSACTIONS'
// Avisos sobre o banco não contam no teto semanal: ou a pessoa pediu
// (lançamentos novos), ou é a conexão dela parando (ADR-028).
const OUTSIDE_WEEKLY_CAP_KINDS = [BANK_TRANSACTIONS_KIND, BANK_CONNECTION_KIND, BANK_CONSENT_KIND]

// No máximo isso por pessoa por semana (contando todos os tipos) — aviso
// demais vira ruído e a pessoa desliga tudo.
export const MAX_NOTIFICATIONS_PER_WEEK = 3
// Só envia entre 8h e 21h (horário de Brasília): o job roda de hora em hora,
// e "sua semana começou" à meia-noite e pouco não ajuda ninguém.
export const SEND_FROM_HOUR = 8
export const SEND_UNTIL_HOUR = 21
// Chamada para planejar o mês nos primeiros dias do período.
const MONTH_PLAN_DAYS = 5

// A chamada da marca (ADR-030 do app) vai no título; o corpo diz o que fazer:
// revisar o rascunho que já existe ou montar o plano do zero.
export const BRAND_CALL = 'Domine o mês. Fique no azul.'
export function monthPlanPayload(hasDraft: boolean) {
    return {
        title: BRAND_CALL,
        body: hasDraft ? 'O rascunho do plano está pronto para revisar.' : 'Monte o plano do mês em poucos minutos.',
        url: '/plan',
    }
}
const WEEKLY_ALERT_SHARE = 0.8

const hourFormatter = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23' })
const weekdayFormatter = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' })

function formatMoney(value: number): string {
    return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDay(isoDate: string): string {
    const date = parseISODate(isoDate)!
    const dd = String(date.getDate()).padStart(2, '0')
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    return `${weekdayFormatter.format(date)} (${dd}/${mm})`
}

type Candidate = { kind: 'WEEK_START' | 'WEEKLY_80' | 'MONTH_PLAN'; periodKey: string; payload: PushPayload }

// Job de notificações (POST /internal/notifications/run, chamado de hora em
// hora por um cron). Idempotente: cada aviso é registrado em NotificationLog
// (userId + tipo + semana/mês) antes de enviar, então rodar de novo na mesma
// hora/semana não repete nada.
@injectable()
export class NotificationService implements INotificationUseCase {
    constructor(
        @inject(TOKENS.PushRepository) private pushRepository: IPushRepository,
        @inject(TOKENS.PushService) private pushService: IPushUseCase,
        @inject(TOKENS.PushSender) private sender: IPushSender,
        @inject(TOKENS.SettingRepository) private settingRepository: ISettingRepository,
        @inject(TOKENS.UserRepository) private userRepository: IUserRepository,
        @inject(TOKENS.PlanRepository) private planRepository: IPlanRepository,
        @inject(TOKENS.PlanService) private planService: IPlanUseCase,
        // Opcional só pra não obrigar os testes antigos a montar a Pluggy.
        @inject(TOKENS.PluggyRepository) private pluggyRepository?: IPluggyRepository,
    ) { }

    private isQuietHour(now: Date): boolean {
        const hour = Number(hourFormatter.format(now))
        return hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR
    }

    async run(now: Date = new Date()): Promise<NotificationRunResult> {
        if (!this.sender.isConfigured()) return { configured: false, quietHours: false, usersEvaluated: 0, sent: 0 }

        if (this.isQuietHour(now)) return { configured: true, quietHours: true, usersEvaluated: 0, sent: 0 }

        const userIds = await this.pushRepository.findUserIdsWithSubscriptions()
        let usersEvaluated = 0
        let sent = 0

        for (const userId of userIds) {
            try {
                const user = await this.userRepository.findById(userId)
                // Inscrição é sempre da pessoa (conta pessoal); conta do casal não recebe.
                if (!user || user.accountType !== 'PERSONAL') continue
                usersEvaluated++
                sent += await this.evaluateUser(userId, now)
                if (await this.notifyBankTransactions(userId, now)) sent++
                sent += await this.notifyBankHealth(userId, now)
            } catch (error: any) {
                // Um usuário com dado inesperado não pode travar o job inteiro.
                console.error(`[notifications] falha avaliando usuário ${userId}:`, error?.message ?? error)
            }
        }

        return { configured: true, quietHours: false, usersEvaluated, sent }
    }

    async evaluateUser(userId: string, now: Date): Promise<number> {
        const settings = await this.settingRepository.findByUserId(userId)
        const prefs = normalizeNotificationPrefs(settings?.notificationPrefs)
        if (!prefs.weekStart && !prefs.weekly80 && !prefs.monthPlan) return 0

        const monthStartDay = settings?.monthStartDay ?? 1
        const firstDayOfWeek = settings?.firstDayOfWeek ?? 0
        const today = todayInSaoPaulo(now)
        const key = getPeriodKeyForDate(today, monthStartDay)

        const candidates: Candidate[] = []

        if (prefs.weekStart || prefs.weekly80) {
            const week = await this.planService.getWeek(userId, key.year, key.month, toISODate(today), now)
            if (week.enabled) {
                const w = week as WeekDTO
                if (prefs.weekStart && today.getDay() === firstDayOfWeek) {
                    candidates.push({
                        kind: 'WEEK_START',
                        periodKey: w.weekStart,
                        payload: { title: 'Sua semana começou', body: `Sua semana começou: ${formatMoney(w.limit)} para gastar até ${formatDay(w.weekEnd)}`, url: '/week' },
                    })
                }
                // A sobra guardada conta no limite, mas não é gasto: não dispara o aviso.
                const spent = w.spentThisWeek - (w.savedThisWeek?.amount ?? 0)
                if (prefs.weekly80 && w.limit > 0 && spent >= WEEKLY_ALERT_SHARE * w.limit) {
                    candidates.push({
                        kind: 'WEEKLY_80',
                        periodKey: w.weekStart,
                        payload: { title: 'Limite da semana', body: 'Você já usou 80% do limite da semana', url: '/week' },
                    })
                }
            }
        }

        if (prefs.monthPlan) {
            const period = getPlanPeriod(key.year, key.month, monthStartDay)
            const dayOfPeriod = daysInclusive(period.start, today)
            if (dayOfPeriod >= 1 && dayOfPeriod <= MONTH_PLAN_DAYS) {
                const plan = await this.planRepository.findPlan(userId, key.year, key.month)
                if (!plan || plan.status === 'DRAFT') {
                    candidates.push({
                        kind: 'MONTH_PLAN',
                        periodKey: `${key.year}-${String(key.month).padStart(2, '0')}`,
                        payload: monthPlanPayload(plan?.status === 'DRAFT'),
                    })
                }
            }
        }

        if (candidates.length === 0) return 0

        // Teto semanal: conta tudo que já foi enviado desde o início da semana
        // de calendário configurada.
        const weekStart = addDays(today, -((today.getDay() - firstDayOfWeek + 7) % 7))
        let sentThisWeek = await this.pushRepository.countLogsSince(userId, weekStart, OUTSIDE_WEEKLY_CAP_KINDS)
        let sent = 0

        for (const candidate of candidates) {
            if (sentThisWeek >= MAX_NOTIFICATIONS_PER_WEEK) break
            const registered = await this.pushRepository.tryCreateLog(userId, candidate.kind, candidate.periodKey, now)
            if (!registered) continue

            const delivered = await this.pushService.sendToUser(userId, candidate.payload, now)
            if (delivered === 0) {
                // Nada chegou (falha temporária ou sem inscrição válida) — libera
                // pra tentar de novo na próxima rodada.
                await this.pushRepository.deleteLog(userId, candidate.kind, candidate.periodKey)
                continue
            }
            sent++
            sentThisWeek++
        }
        return sent
    }

    // O sync do webhook marca a conexão (`bankNotifyPendingSince`) quando traz
    // pendência nova. Aqui avisa e limpa a marca — ou só limpa, se a pessoa já
    // revisou tudo pelo app (nada criado desde a marca continua pendente) ou
    // desligou esse aviso. Fora do horário, a marca fica pro job das 8h.
    async notifyBankTransactions(userId: string, now: Date = new Date()): Promise<boolean> {
        if (!this.pluggyRepository || !this.sender.isConfigured()) return false
        const connection = await this.pluggyRepository.findConnectionByUserId(userId)
        const since = connection?.bankNotifyPendingSince
        if (!connection || !since) return false

        const settings = await this.settingRepository.findByUserId(userId)
        if (!normalizeNotificationPrefs(settings?.notificationPrefs).bankTransactions) {
            await this.pluggyRepository.clearBankNotifyPending(connection.id)
            return false
        }

        const count = await this.pluggyRepository.countPendingCreatedSince(userId, since)
        if (count === 0) {
            await this.pluggyRepository.clearBankNotifyPending(connection.id)
            return false
        }
        if (this.isQuietHour(now)) return false

        // Um por dia: se já avisou hoje, a marca fica e o aviso sai amanhã
        // (se ainda houver o que revisar).
        const periodKey = toISODate(todayInSaoPaulo(now))
        const registered = await this.pushRepository.tryCreateLog(userId, BANK_TRANSACTIONS_KIND, periodKey, now)
        if (!registered) return false

        const payload: PushPayload = {
            title: 'Extrato do banco',
            body: count === 1 ? '1 lançamento novo do banco para revisar' : `${count} lançamentos novos do banco para revisar`,
            url: '/bank-sync',
        }
        const delivered = await this.pushService.sendToUser(userId, payload, now)
        if (delivered === 0) {
            await this.pushRepository.deleteLog(userId, BANK_TRANSACTIONS_KIND, periodKey)
            return false
        }
        await this.pluggyRepository.clearBankNotifyPending(connection.id)
        return true
    }

    // Conexão quebrada: no máximo um lembrete por semana por banco.
    // Autorização vencendo: um aviso com 30 dias e outro com 7. Só olha banco
    // com conta ligada (um item solto, nunca usado, não vale um push).
    async notifyBankHealth(userId: string, now: Date = new Date()): Promise<number> {
        if (!this.pluggyRepository || !this.sender.isConfigured() || this.isQuietHour(now)) return 0

        const settings = await this.settingRepository.findByUserId(userId)
        if (!normalizeNotificationPrefs(settings?.notificationPrefs).bankConnection) return 0

        const items = await this.pluggyRepository.findItemsWithCardsByUserId(userId)
        let sent = 0
        for (const item of items) {
            if (item.accountMappings.length === 0) continue
            const notice = healthNotice(item, item.accountMappings[0]?.card.name ?? null, now)
            if (!notice) continue

            const registered = await this.pushRepository.tryCreateLog(userId, notice.kind, notice.periodKey, now)
            if (!registered) continue
            const delivered = await this.pushService.sendToUser(userId, { title: notice.title, body: notice.body, url: '/bank-sync' }, now)
            if (delivered === 0) {
                await this.pushRepository.deleteLog(userId, notice.kind, notice.periodKey)
                continue
            }
            sent++
        }
        return sent
    }
}
