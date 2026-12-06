import { describe, it, expect } from 'vitest'
import { isKnownPushEndpoint } from '../push.validator'

describe('isKnownPushEndpoint', () => {
    it.each([
        ['Chrome e Edge (FCM)', 'https://fcm.googleapis.com/fcm/send/abc:def'],
        ['Firefox', 'https://updates.push.services.mozilla.com/wpush/v2/abc'],
        ['Safari e iPhone', 'https://web.push.apple.com/QGx2abc'],
        ['Windows (WNS)', 'https://wns2-by3p.notify.windows.com/w/?token=abc'],
    ])('aceita %s', (_, endpoint) => {
        expect(isKnownPushEndpoint(endpoint)).toBe(true)
    })

    it.each([
        ['host qualquer', 'https://atacante.tld/x'],
        ['rede interna', 'https://10.0.0.5/x'],
        ['porta trocada', 'https://fcm.googleapis.com:8443/fcm/send/abc'],
        ['sem TLS', 'http://fcm.googleapis.com/fcm/send/abc'],
        ['sufixo sem o ponto', 'https://evilnotify.windows.com/x'],
        ['host que só começa igual', 'https://fcm.googleapis.com.atacante.tld/x'],
        ['credencial na URL', 'https://user:pass@fcm.googleapis.com/x'],
        ['não é URL', 'nao-url'],
    ])('recusa %s', (_, endpoint) => {
        expect(isKnownPushEndpoint(endpoint)).toBe(false)
    })
})
