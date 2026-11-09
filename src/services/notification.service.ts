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

// No máximo isso por pessoa por semana (contando todos os tipos) — aviso
// demais vira ruído e a pessoa desliga tudo.
export const MAX_NOTIFICATIONS_PER_WEEK = 3
// Só envia entre 8h e 21h (horário de Brasília): o job roda de hora em hora,
// e "sua semana começou" à meia-noite e pouco não ajuda ninguém.
export const SEND_FROM_HOUR = 8
export const SEND_UNTIL_HOUR = 21
// "Hora de planejar o mês" nos primeiros dias do período.
const MONTH_PLAN_DAYS = 5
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
    ) { }

    async run(now: Date = new Date()): Promise<NotificationRunResult> {
        if (!this.sender.isConfigured()) return { configured: false, quietHours: false, usersEvaluated: 0, sent: 0 }

        const hour = Number(hourFormatter.format(now))
        if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return { configured: true, quietHours: true, usersEvaluated: 0, sent: 0 }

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
                        payload: { title: 'Planejamento do mês', body: 'Hora de planejar o mês', url: '/plan' },
                    })
                }
            }
        }

        if (candidates.length === 0) return 0

        // Teto semanal: conta tudo que já foi enviado desde o início da semana
        // de calendário configurada.
        const weekStart = addDays(today, -((today.getDay() - firstDayOfWeek + 7) % 7))
        let sentThisWeek = await this.pushRepository.countLogsSince(userId, weekStart)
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
}
