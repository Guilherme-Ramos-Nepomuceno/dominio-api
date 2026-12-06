# ADR-025: Conexão da Pluggy pelo widget e aviso por webhook, com a conta de cada pessoa

- **Data**: 2026-11-10
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: integração, open-finance, notificações

## Contexto e problema

Conectar um banco exigia dois passos manuais: criar as credenciais no dashboard da Pluggy e depois copiar o `itemId` de lá para o app. Depois de conectado, o extrato só chegava quando a pessoa abria o app ([ADR-007](007-sincronizacao-automatica-da-pluggy.md)). Esses foram os dois maiores motivos de abandono.

Tudo precisa caber no plano gratuito de cada pessoa (MeuPluggy, uso pessoal), sem custo para o Dominio.

## O que foi verificado na conta gratuita (2026-11-10)

Teste feito com credenciais reais de uma conta gratuita:

- `createConnectToken` funciona, inclusive com `webhookUrl`, `clientUserId` e `oauthRedirectUri`. Com o token, `GET /connectors` mostra só o MeuPluggy (id 200, OAuth).
- Criar um item direto pela API é recusado: `400 CREATE_ITEMS_API_FREE_DISABLED`, com a mensagem "Free subscription can only create items through our Connect Widget".
- O mesmo pedido, feito pelo widget Pluggy Connect com esse token, funciona. O item é criado e o botão "Conectar" abre um popup com o login do MeuPluggy.
- `createWebhook` e `deleteWebhook` funcionam com as credenciais da conta gratuita.

## Opções consideradas

- **Colar o `itemId` à mão** (como era): dois passos manuais, e o maior motivo de abandono.
- **Criar o item direto pela API**: recusado na conta gratuita (`CREATE_ITEMS_API_FREE_DISABLED`).
- **Widget Pluggy Connect com o connect token da pessoa** (escolhida para conectar).
- Para o extrato chegar: **só a sincronização ao entrar** ([ADR-007](007-sincronizacao-automatica-da-pluggy.md)), que depende de a pessoa abrir o app, ou **webhook da Pluggy com push** (escolhida).

## Decisão

### Conexão pelo widget

- `POST /pluggy/connect-token` gera, com as credenciais da própria pessoa, um connect token de 30 minutos (`clientUserId` = id dela, `avoidDuplicates`).
- O front abre o Pluggy Connect restrito ao MeuPluggy (`connectorIds: [200]`, `selectedConnectorId: 200`). No `onSuccess`, envia o `item.id` para o `POST /pluggy/items` que já existia.
- Colar o `itemId` à mão continua possível, como alternativa.

### Quem ainda não conectou

- A tela do banco mostra a conexão direta pelo Domínio como "em breve", com "Me avise quando chegar". O pedido fica em `User.bankDirectInterestAt`, um sinal de demanda que não some com a retenção dos eventos. No demo, a rota é bloqueada.
- A conexão disponível hoje é a da credencial da própria pessoa na Pluggy, com o passo a passo junto do formulário. Teste: `e2e/bank-direct.spec.ts` (Dominio).

### Webhook e push

- Cada conexão ganha um webhook na aplicação Pluggy da pessoa, com o evento `all` (os eventos tratados estão no [ADR-028](028-saude-da-conexao-e-investimentos-da-pluggy.md)). Ele aponta para `POST {API_PUBLIC_URL}/webhooks/pluggy/:connectionId`.
- O webhook é registrado ao salvar as credenciais, ao adicionar um item e, para conexões que já existiam, no próximo sync. Sem `API_PUBLIC_URL`, como no dev local, nada é registrado.
- **Autenticação:** a Pluggy não assina webhooks. Cada conexão tem um segredo próprio, enviado no header `x-dominio-webhook-secret`, e o banco guarda só o hash sha256 dele. Conexão desconhecida recebe 404, e segredo errado recebe 401; a Pluggy não reenvia nenhum dos dois.
- **Processamento:** a resposta é 202 na hora, porque a Pluggy espera até 10 segundos. Em segundo plano roda `sync(..., { source: 'webhook' })`, que ignora o intervalo de 6 horas do sync automático, mas respeita a trava e nunca lança erro.
- **Marcação para o push:** se o sync trouxe pendências novas, a conexão é marcada com `bankNotifyPendingSince`.
- **Push "N lançamentos novos do banco para revisar":**
  - sai no máximo uma vez por dia (`NotificationLog` do tipo `BANK_TRANSACTIONS`), só entre 8h e 21h;
  - não conta no teto semanal dos avisos do plano;
  - tem preferência própria (`notificationPrefs.bankTransactions`, ligada por padrão).
- **Fora do horário:** se o webhook chegar de madrugada, o job de notificações (de hora em hora) entrega o aviso depois. Se a pessoa já revisou tudo pelo app, a marca é limpa sem aviso.
- **Troca de credenciais:** o webhook antigo é apagado na aplicação anterior, usando a credencial anterior, e um novo é registrado.

### Consequências positivas

- Conectar vira colar duas credenciais e tocar num botão, sem copiar `itemId`.
- O extrato chega e avisa sozinho, sem a pessoa precisar lembrar de abrir o app.
- O custo continua zero: token, widget e webhook rodam na conta gratuita de cada pessoa.

### Consequências negativas

- No MeuPluggy, o item espelho só atualiza quando o item original atualiza, mais ou menos a cada 24h. O aviso chega no máximo uma vez por dia, não em tempo real.
- Cada banco conectado no MeuPluggy precisa ser autorizado separadamente no widget, o que dá um item por banco.
- A API precisa responder em 10 segundos. Ela é mantida acordada ([ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md)); se o monitor parar, a Pluggy tenta de novo depois de ~15 minutos e de ~2 horas.
- A autorização do MeuPluggy vale 1 ano. Depois disso, a pessoa precisa conectar de novo. O app avisa 30 e 7 dias antes ([ADR-028](028-saude-da-conexao-e-investimentos-da-pluggy.md)).

## Links

- [ADR-007](007-sincronizacao-automatica-da-pluggy.md)
- [ADR-008](008-rituais-pwa-e-web-push.md), [ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md), [ADR-028](028-saude-da-conexao-e-investimentos-da-pluggy.md)
- [Pluggy: Meu Pluggy para uso pessoal](https://docs.pluggy.ai/en/docs/guides/meu-pluggy-personal-use)
- [Pluggy: Webhooks](https://docs.pluggy.ai/docs/webhooks)
