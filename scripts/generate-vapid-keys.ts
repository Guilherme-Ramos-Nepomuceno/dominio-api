// Gera um par de chaves VAPID novo pro Web Push e só IMPRIME no terminal —
// não grava em lugar nenhum. Copie os valores pras variáveis de ambiente
// (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) do servidor e do front.
//
// Uso: npm run vapid:generate
import webpush from 'web-push'

const { publicKey, privateKey } = webpush.generateVAPIDKeys()

console.log('VAPID_PUBLIC_KEY=' + publicKey)
console.log('VAPID_PRIVATE_KEY=' + privateKey)
console.log('# Defina também VAPID_SUBJECT=mailto:seu-email@exemplo.com')
