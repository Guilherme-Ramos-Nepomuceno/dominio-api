# ADR-028: Saúde da conexão, investimentos e webhook completo da Pluggy

- **Data**: 2026-11-14
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: integração, open-finance, notificações, reservas

## Contexto e problema

O app usava 9 dos ~35 métodos do `pluggy-sdk` e só o webhook `item/updated`. Isso deixava três buracos:

- **Conexão quebrada em silêncio.** Quando a autorização no banco caía ou vencia (vale 1 ano no MeuPluggy, ver [ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md)), o extrato parava de chegar sem aviso. A pessoa podia achar que simplesmente não tinha gastado.
- **Reservas sem o dinheiro real.** O saldo de cada reserva era digitado à mão, mesmo com o dinheiro aplicado num CDB ou numa LCI que o banco já informa.
- **"Desconectar" não desconectava.** Não havia como remover um banco. E, mesmo se houvesse, o item continuaria na Pluggy da pessoa, lendo os dados.

Além disso, quando o banco cancelava ou corrigia um lançamento, a pendência antiga ficava na revisão, porque o sync só faz upsert por `externalId`.

## O que foi verificado no MeuPluggy gratuito (2026-11-14)

Teste com credenciais reais, 4 itens:

- `fetchItem` traz `status`, `executionStatus`, `error`, `lastUpdatedAt` e `consentExpiresAt` em todos os itens.
- O conector 200 (MeuPluggy) lista os produtos `ACCOUNTS, TRANSACTIONS, CREDIT_CARDS, INVESTMENTS, INVESTMENTS_TRANSACTIONS, PAYMENT_DATA, IDENTITY, BROKERAGE_NOTE`.
- `fetchInvestments` funciona: um item do Inter trouxe 18 investimentos (17 resgatados e 1 LCI ativa), com saldo bruto, valor aplicado, taxa (90% do CDI) e vencimento. `fetchInvestmentTransactions` também funciona.
- **Empréstimos não vêm.** `LOANS` aparece no consentimento, mas não nos produtos do conector, e `fetchLoans` voltou vazio nos 4 itens. Por isso empréstimos ficaram de fora.
- `createWebhook('all', ...)` é aceito na conta gratuita. O webhook de teste foi criado e apagado na hora.

## Opções consideradas

- **Conexão quebrada**: esperar a pessoa notar que o extrato parou (como era), ou conferir o item a cada sync e avisar por push (escolhida).
- **Desconectar**: apagar só no Domínio deixaria a Pluggy da pessoa lendo os dados. O item é apagado primeiro na Pluggy (escolhida, LGPD).
- **Webhook**: um por evento multiplica registros e migrações. Um só, com o evento `all`, ignora o que não usamos (escolhida).
- **Empréstimos**: ficaram de fora porque o conector do MeuPluggy não os entrega.

## Decisão

### Saúde da conexão

- `PluggyItem` ganha `bankStatus`, `bankExecutionStatus`, `bankErrorCode`, `consentExpiresAt`, `bankUpdatedAt` e `healthCheckedAt`.
- Esses campos são atualizados:
  - em cada sync, com um `fetchItem` por banco;
  - ao adicionar o item;
  - pelos webhooks `item/error`, `item/waiting_user_*`, `item/login_succeeded` e `item/deleted`.
- `utils/pluggy-item-health.ts` resume tudo num estado:
  - `RECONNECT`: login com erro, banco esperando ação da pessoa, ou autorização vencida;
  - `DELETED`: o item sumiu da Pluggy (404). É um status nosso, não da Pluggy;
  - `ATTENTION`: o banco está há mais de 3 dias sem atualizar. Um `OUTDATED` recente é tratado como soluço do banco;
  - `OK` e `UNKNOWN` (ainda não conferido).
- Um item `DELETED` é pulado no sync, em vez de derrubar com 404 o sync dos outros bancos.
- **Reconectar** usa `createConnectToken(itemId)` e abre o widget com `updateItem`. O sync que roda em seguida reconfere a saúde.
- **Push**:
  - tipo `BANK_CONNECTION`: no máximo um por semana por banco enquanto a conexão estiver quebrada;
  - tipo `BANK_CONSENT`: um aviso com 30 dias e outro com 7 dias antes de a autorização vencer;
  - só vale para banco com conta ligada;
  - fica fora do teto semanal, como `BANK_TRANSACTIONS`;
  - tem preferência própria (`notificationPrefs.bankConnection`, ligada por padrão).

### Investimentos e reservas

- Nova tabela `PluggyInvestment`, com upsert por id da Pluggy a cada sync. Uma falha aqui nunca derruba o sync das transações.
- Como o investimento entra no saldo das reservas (dividido entre reservas, rendimento, resgate e aviso) está no [ADR-033 (Dominio)](../../../Dominio/docs/adr/033-composicao-do-saldo-das-reservas.md). A ligação antiga, de um investimento inteiro numa reserva (`PluggyInvestment.savingsGoalId`), é convertida pelo ajuste automático e não é mais gravada.

### Remover banco

- `DELETE /pluggy/items/:id` apaga o item primeiro na Pluggy da pessoa e só depois aqui.
- Se a Pluggy falhar, devolve 502 e nada muda aqui. Se a Pluggy responder 404 (já apagado lá), segue normalmente.
- Saem junto, em cascata, as contas ligadas, as pendências e os investimentos. As transações já confirmadas ficam.

### Webhook `all`

- Cada conexão passa a ter um webhook só, com o evento `all`, no lugar de um por evento.
- Conexões antigas (`webhookEvent` nulo) migram sozinhas no próximo sync: `updateWebhook(id, { event: 'all' })`, mantendo a URL e o segredo. Se o webhook antigo sumiu (404), um novo é criado.
- `transactions/deleted` tira da revisão as pendências daquele item.
- `transactions/updated` reconsulta cada pendência e corrige data, valor, tipo e descrição do banco. Nunca muda o nome, a categoria ou as decisões da pessoa.
- Eventos que não usamos (`transactions/created`, `connector/status_updated`, pagamentos) recebem 200 e são ignorados.

### Consequências positivas

- A pessoa fica sabendo quando um banco parou e reconecta com um toque, antes de perder lançamentos.
- As reservas mostram o dinheiro real, com rendimento, sem digitar nada.
- "Desconectar" corta de verdade o acesso aos dados (LGPD).
- Lançamentos cancelados pelo banco deixam de virar pendência fantasma.
- O custo continua zero: tudo roda na conta gratuita de cada pessoa.

### Consequências negativas

- Um `fetchItem` a mais por banco em cada sync.
- O webhook `all` chama a API também em eventos que ignoramos (respondemos 200 na hora).
- As transações de investimento (`fetchInvestmentTransactions`) ainda não são usadas. Elas poderiam marcar sozinhas a "Aplicação RDB" do extrato como transferência para a reserva.

## Links

- [ADR-007](007-sincronizacao-automatica-da-pluggy.md)
- [ADR-024](024-migrations-somente-aditivas.md)
- [ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md)
- [ADR-033 (Dominio)](../../../Dominio/docs/adr/033-composicao-do-saldo-das-reservas.md)
