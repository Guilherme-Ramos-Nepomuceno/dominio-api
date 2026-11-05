# ADR-008: Rituais semanais e mensais com PWA instalável e web push

- **Data**: 2026-10-30
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: retenção, notificações, infraestrutura

## Contexto e problema

As features de planejamento só viram hábito se tiverem hora marcada. O app só tinha a central de notificações interna, que só é vista por quem já abriu o app. Sem um gatilho fora do app, o ritual semanal depende da memória da pessoa.

## Opções consideradas

- Transformar o app num PWA, com web push
- E-mail ou WhatsApp
- App nativo com push nativo

## Decisão

- Três rituais:
  - **Planejar o mês**: no dia de início do período, com lembrete até o dia 5.
  - **Check-in da semana**: no primeiro dia da semana.
  - **Fechar o mês**.
- O app vira um **PWA instalável**, com web push (`web-push` e chaves VAPID).
  - Cada dispositivo é uma inscrição (`PushSubscription`).
  - O envio fica registrado em `NotificationLog`, com unicidade por usuário, tipo e período, para não repetir.
- **No máximo 3 tipos por semana**, todos desativáveis (`Setting.notificationPrefs`, nulo = tudo ligado): início da semana, 80% do limite atingido e início do mês. A caixa "A classificar" não gera notificação.
- O disparo é feito por um job externo que chama uma rota interna, protegida pelo header `x-cron-secret`, sem login.
- Se o push não estiver configurado no servidor, a API responde 503 e o front mostra "indisponível".

### Consequências positivas

- Funciona com o front que já existe, sem publicar em loja.
- O log com unicidade impede notificação duplicada se o job rodar duas vezes.

### Consequências negativas

- No iPhone, o push só funciona com o app adicionado à tela inicial (iOS 16.4+). Por isso o onboarding pede essa instalação.
- O job depende de um agendador externo e de um segredo a mais para guardar.

## Links

- [ADR-003](003-limite-semanal-dinamico.md), [ADR-010 (Dominio)](../../../Dominio/docs/adr/010-vitorias-e-sequencia-no-azul.md)
