// Saúde de uma conexão com banco (Item da Pluggy), a partir do que a Pluggy
// devolve em `fetchItem` e nos webhooks de erro. Funções puras: a tela de
// banco mostra o estado, e o job de notificações decide se avisa (ADR-028).

// Status em que só a pessoa resolve: entrar de novo no banco pelo widget.
const RECONNECT_STATUSES = new Set(['LOGIN_ERROR', 'WAITING_USER_ACTION', 'WAITING_USER_INPUT'])

// Nosso, não da Pluggy: o item sumiu de lá (apagado no MeuPluggy ou no
// dashboard). Não tem o que reconectar: só remover e conectar de novo.
export const ITEM_DELETED_STATUS = 'DELETED'

// No MeuPluggy o banco atualiza a cada ~24h. Três dias sem atualizar já não é
// soluço do banco, e a pessoa pode achar que simplesmente não gastou nada.
export const STALE_AFTER_DAYS = 3
// Aviso de autorização vencendo: um com 30 dias de antecedência, outro com 7.
export const CONSENT_WARN_DAYS = 30
export const CONSENT_URGENT_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

export type ItemHealthState = 'OK' | 'ATTENTION' | 'RECONNECT' | 'DELETED' | 'UNKNOWN'

export interface ItemHealthInput {
    bankStatus: string | null
    bankErrorCode: string | null
    consentExpiresAt: Date | null
    bankUpdatedAt: Date | null
}

export interface ItemHealth {
    state: ItemHealthState
    // Frase curta pra pessoa, ou null quando está tudo certo.
    reason: string | null
    // Dias até a autorização no banco vencer (negativo = já venceu).
    consentDaysLeft: number | null
}

function daysUntil(date: Date, now: Date): number {
    return Math.ceil((date.getTime() - now.getTime()) / DAY_MS)
}

function formatDayMonth(date: Date): string {
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
}

function reconnectReason(errorCode: string | null): string {
    if (errorCode === 'USER_AUTHORIZATION_NOT_GRANTED' || errorCode === 'USER_AUTHORIZATION_PENDING') {
        return 'A autorização no banco foi negada ou não terminou'
    }
    if (errorCode === 'ACCOUNT_LOCKED' || errorCode === 'ACCOUNT_NEEDS_ACTION') return 'O banco pediu uma ação na sua conta'
    return 'O banco pediu para você entrar de novo'
}

export function itemHealth(item: ItemHealthInput, now: Date = new Date()): ItemHealth {
    const consentDaysLeft = item.consentExpiresAt ? daysUntil(item.consentExpiresAt, now) : null
    if (!item.bankStatus) return { state: 'UNKNOWN', reason: null, consentDaysLeft }

    if (item.bankStatus === ITEM_DELETED_STATUS) {
        return { state: 'DELETED', reason: 'Essa conexão foi removida no MeuPluggy', consentDaysLeft }
    }
    if (consentDaysLeft !== null && consentDaysLeft <= 0) {
        return { state: 'RECONNECT', reason: 'A autorização do banco venceu', consentDaysLeft }
    }
    if (RECONNECT_STATUSES.has(item.bankStatus)) {
        return { state: 'RECONNECT', reason: reconnectReason(item.bankErrorCode), consentDaysLeft }
    }
    if (item.bankUpdatedAt && now.getTime() - item.bankUpdatedAt.getTime() > STALE_AFTER_DAYS * DAY_MS) {
        return { state: 'ATTENTION', reason: `O banco não atualiza desde ${formatDayMonth(item.bankUpdatedAt)}`, consentDaysLeft }
    }
    return { state: 'OK', reason: null, consentDaysLeft }
}

export interface HealthNotice {
    kind: typeof BANK_CONNECTION_KIND | typeof BANK_CONSENT_KIND
    // Chave de idempotência do NotificationLog — define de quanto em quanto
    // tempo o mesmo aviso pode se repetir.
    periodKey: string
    title: string
    body: string
}

export const BANK_CONNECTION_KIND = 'BANK_CONNECTION'
export const BANK_CONSENT_KIND = 'BANK_CONSENT'

// Semana corrida desde 1970: enquanto a conexão continuar quebrada, lembra no
// máximo uma vez por semana (por item e por estado).
function weekBucket(now: Date): number {
    return Math.floor(now.getTime() / (7 * DAY_MS))
}

export function healthNotice(item: ItemHealthInput & { id: string }, bankLabel: string | null, now: Date = new Date()): HealthNotice | null {
    const health = itemHealth(item, now)
    const bank = bankLabel ? `com ${bankLabel}` : 'com um dos seus bancos'

    if (health.state === 'RECONNECT' || health.state === 'DELETED' || health.state === 'ATTENTION') {
        const action = health.state === 'DELETED' ? 'Conecte de novo' : health.state === 'RECONNECT' ? 'Toque para reconectar' : 'Confira a conexão'
        return {
            kind: BANK_CONNECTION_KIND,
            periodKey: `${item.id}:${health.state}:${weekBucket(now)}`,
            title: 'Conexão com o banco',
            body: `A conexão ${bank} parou de sincronizar. ${health.reason}. ${action}.`,
        }
    }

    const days = health.consentDaysLeft
    if (health.state === 'OK' && days !== null && days > 0 && days <= CONSENT_WARN_DAYS && item.consentExpiresAt) {
        const stage = days <= CONSENT_URGENT_DAYS ? 'urgent' : 'warn'
        return {
            kind: BANK_CONSENT_KIND,
            periodKey: `${item.id}:${item.consentExpiresAt.toISOString().slice(0, 10)}:${stage}`,
            title: 'Autorização do banco',
            body: `A autorização ${bank} vence em ${days} dia${days === 1 ? '' : 's'}. Renove para o extrato continuar chegando.`,
        }
    }
    return null
}
