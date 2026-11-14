# ADR-026: Job de notificações dentro da API, e API mantida acordada

- **Data**: 2026-11-14
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: infra, notificações, open-finance

## Contexto e problema

O job de notificações (`notificationService.run()`) deveria rodar de hora em hora. Ele era disparado por um workflow do GitHub Actions (`0 * * * *`) que chamava `POST /internal/notifications/run`. Isso substituía o disparo externo do [ADR-008](008-rituais-pwa-e-web-push.md).

Na prática, de 12 a 14/11/2026 o GitHub rodou 9 vezes, quando deveriam ser cerca de 58. As execuções saíam a cada 4 a 8 horas. A documentação do GitHub avisa que agendamentos na virada da hora atrasam ou são descartados sem erro quando há carga.

Um segundo problema vem do Render free: a API dorme após 15 minutos sem tráfego, e acordar leva uns 50 segundos. O webhook da Pluggy ([ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md)) espera só 10 segundos e tenta 3 vezes: na hora, depois de ~15 minutos e depois de ~2 horas. A 2ª tentativa disputa corrida com o Render voltando a dormir, e a 3ª quase sempre encontra a API dormindo. Se as três falham, o aviso do dia se perde, e os lançamentos só chegam quando a pessoa abre o app.

## Opções consideradas

- Manter o GitHub Actions, mudando para um minuto fora da virada da hora
- Cron Job do Render (pago)
- Agendador externo (cron-job.org) chamando a rota do job
- **Timer dentro do processo da API e API mantida acordada por um monitor externo**

## Decisão

- **Job no processo:** `src/jobs/notifications-scheduler.ts` roda o job ~30 segundos depois do boot e depois de hora em hora, no minuto :05. A rodada do boot põe em dia o que ficou pendente depois de um deploy ou restart. O job já era idempotente (`NotificationLog`), então rodar a mais não repete aviso.
  - Uma rodada não encavala com outra, e uma falha não derruba o agendamento.
  - Liga com `NOTIFICATIONS_JOB_ENABLED=true`. O padrão é desligado, para o dev local não disparar push.
- **API acordada:** um monitor gratuito (UptimeRobot, cron-job.org…) chama `GET /health` a cada 10 minutos. A rota não toca no banco.
  - Um serviço ligado 24/7 gasta cerca de 744 h por mês, dentro das 750 h do plano free, desde que seja o único serviço free da conta.
- **GitHub Actions removido.** A rota `POST /internal/notifications/run` (com `CRON_SECRET`) continua para disparo manual.

### Consequências positivas

- O job roda na hora certa, sem depender da fila do GitHub.
- O webhook da Pluggy encontra a API acordada e responde dentro dos 10 segundos.
- Custo continua zero.

### Consequências negativas

- O timer depende do processo estar de pé. Se o monitor parar, a API volta a dormir e o job para junto, até a próxima requisição acordá-la (a rodada do boot põe em dia).
- O Render pode reiniciar serviços free a qualquer momento. O monitor acorda a API de novo em até 10 minutos.
- Com mais de uma instância, cada uma rodaria o job. Hoje é uma só, e o `NotificationLog` evita aviso duplicado mesmo assim.

## Links

- [ADR-008](008-rituais-pwa-e-web-push.md)
- [ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md)
- [Pluggy: Webhooks](https://docs.pluggy.ai/docs/webhooks)
- [GitHub: evento schedule](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule)
