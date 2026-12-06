import { z } from 'zod'

// Serviços de push dos navegadores (Chrome, Edge, Firefox, Safari/iPhone).
// O endpoint vem do navegador e o servidor faz POST nele: sem esta lista,
// qualquer URL HTTPS virava destino de requisição a partir da API.
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']
const PUSH_HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com']

export function isKnownPushEndpoint(endpoint: string): boolean {
    let url: URL
    try {
        url = new URL(endpoint)
    } catch {
        return false
    }
    if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false
    const host = url.hostname.toLowerCase()
    return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
}

// Formato do PushSubscription.toJSON() do navegador (só o que o servidor usa).
export const subscribePushSchema = z.object({
    endpoint: z.string().url().max(2000).refine(isKnownPushEndpoint, 'Serviço de push não reconhecido'),
    keys: z.object({
        p256dh: z.string().min(1).max(500),
        auth: z.string().min(1).max(500),
    }),
})

export const unsubscribePushSchema = z.object({
    endpoint: z.string().min(1).max(2000),
})
