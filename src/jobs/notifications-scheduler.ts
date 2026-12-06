import { NotificationRunResult } from '../types/usecases/push.usecase'

// Job de notificações rodando dentro do próprio processo da API (ver ADR-026).
// Antes era o GitHub Actions chamando POST /internal/notifications/run, mas o
// GitHub atrasa e descarta agendamentos sem avisar. Como a API fica acordada
// (um monitor externo chama GET /health), um timer aqui dentro basta.

// Minuto de cada hora em que o job roda. Fora da virada da hora de propósito.
// O fuso de Brasília tem offset em horas inteiras, então minuto UTC = minuto local.
export const RUN_AT_MINUTE = 5
// Roda uma vez logo depois de subir: se a API ficou fora do ar (deploy,
// restart do Render), põe em dia o que ficou pendente. O job é idempotente.
export const BOOT_DELAY_MS = 30_000

export function msUntilNextRun(now: Date, minute: number = RUN_AT_MINUTE): number {
    const next = new Date(now.getTime())
    next.setUTCMinutes(minute, 0, 0)
    if (next.getTime() <= now.getTime()) next.setUTCHours(next.getUTCHours() + 1)
    return next.getTime() - now.getTime()
}

export interface NotificationsSchedulerDeps {
    run: () => Promise<NotificationRunResult>
    now?: () => Date
    log?: (message: string) => void
    logError?: (message: string, error: unknown) => void
}

export interface NotificationsScheduler {
    // Uma rodada (exposta pros testes). Nunca lança.
    tick: () => Promise<void>
    stop: () => void
}

export function startNotificationsScheduler(deps: NotificationsSchedulerDeps): NotificationsScheduler {
    const now = deps.now ?? (() => new Date())
    const log = deps.log ?? ((message) => console.log(message))
    const logError = deps.logError ?? ((message, error: any) => console.error(message, error?.message ?? error))

    let running = false
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const tick = async () => {
        // Uma rodada lenta (muitos usuários, push demorando) não pode encavalar
        // com a próxima.
        if (running) return
        running = true
        try {
            const result = await deps.run()
            if (!result.configured) log('[notifications.job] push desligado (VAPID não configurado)')
            else if (result.quietHours) log('[notifications.job] fora do horário de envio')
            else log(`[notifications.job] avaliados=${result.usersEvaluated} enviados=${result.sent}`)
        } catch (error) {
            logError('[notifications.job] falha na rodada:', error)
        } finally {
            running = false
        }
    }

    const schedule = (ms: number) => {
        if (stopped) return
        timer = setTimeout(() => {
            // Recalcula a cada rodada em vez de setInterval: não acumula atraso.
            // O tick não rejeita: a falha da rodada fica no catch dele.
            void tick().then(() => schedule(msUntilNextRun(now())))
        }, ms)
        // Não segura o processo vivo sozinho (o servidor HTTP já segura).
        timer.unref?.()
    }

    // Primeira rodada logo depois do boot; dali em diante, sempre no minuto :05.
    schedule(BOOT_DELAY_MS)
    log(`[notifications.job] agendado: ao subir e de hora em hora no minuto ${String(RUN_AT_MINUTE).padStart(2, '0')}`)

    return {
        tick,
        stop: () => {
            stopped = true
            if (timer) clearTimeout(timer)
        },
    }
}
