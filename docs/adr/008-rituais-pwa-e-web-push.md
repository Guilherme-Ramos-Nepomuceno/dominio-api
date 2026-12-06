# ADR-008: Rituais semanais e mensais com PWA instalável e web push

- **Data**: 2026-10-30
- **Revisado**: 2026-12-06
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
- **No máximo 3 tipos por semana**, todos desativáveis (`Setting.notificationPrefs`, nulo = tudo ligado): início da semana, 80% do limite atingido e início do mês. A caixa "A classificar" não gera notificação. Os avisos do banco ([ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md) e [ADR-028](028-saude-da-conexao-e-investimentos-da-pluggy.md)) ficam fora desse teto e têm preferência própria.
- O disparo é um job dentro da própria API, de hora em hora ([ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md)). A rota interna `POST /internal/notifications/run`, protegida pelo header `x-cron-secret`, fica para disparo manual.
- Se o push não estiver configurado no servidor, a API responde 503 e o front mostra "indisponível".

### Consequências positivas

- Funciona com o front que já existe, sem publicar em loja.
- O log com unicidade impede notificação duplicada se o job rodar duas vezes.

### Consequências negativas

- No iPhone, o push só funciona com o app adicionado à tela inicial (iOS 16.4+). Por isso o onboarding pede essa instalação.
- O job depende de a API estar de pé e acordada ([ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md)).

## Links

- [ADR-003](003-limite-semanal-dinamico.md), [ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md), [ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md), [ADR-028](028-saude-da-conexao-e-investimentos-da-pluggy.md), [ADR-010 (Dominio)](../../../Dominio/docs/adr/010-vitorias-e-sequencia-no-azul.md)
