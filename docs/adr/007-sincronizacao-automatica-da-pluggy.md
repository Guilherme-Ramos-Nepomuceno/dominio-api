# ADR-007: Sincronização automática da Pluggy ao entrar no app

- **Data**: 2026-10-30
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: integração, open-finance

## Contexto e problema

A sincronização (`POST /pluggy/sync`) só rodava quando a pessoa tocava em "Sincronizar" na tela de Open Finance. Ao abrir o app, ela via dados velhos, e o limite da semana ficava errado sem que ela soubesse. Abrir o app precisa recompensar na hora.

## Opções consideradas

- Sincronizar no login e ao abrir o app, com intervalo mínimo e trava
- Job periódico no servidor, para todos os usuários
- Manter só o botão manual

## Decisão

- **Papel**: o extrato chega principalmente pelo webhook da Pluggy ([ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md)). A sincronização ao entrar é a rede de segurança para quando o aviso falhou ou atrasou.
- **Quando**: no login, e ao abrir o app com a sessão ativa, se a última sincronização foi há mais de **6 horas** (`AUTO_SYNC_MIN_INTERVAL_MS`). A chamada é `POST /pluggy/sync?auto=true`.
- **Trava**: `PluggyConnection.syncStartedAt` impede duas sincronizações ao mesmo tempo, por exemplo com dois dispositivos abertos. Uma trava com mais de **30 minutos** é considerada abandonada.
- Roda em segundo plano, sem travar a Home. Se chegarem transações novas, aparece um aviso com atalho para a revisão.
- O botão manual continua existindo e ignora o intervalo.
- Uma falha da Pluggy não bloqueia o login: o erro vai para a central de notificações.
- A sincronização traz o que a Pluggy já tem guardado. **Não** pede ao banco uma atualização nova do item, porque ainda falta confirmar o custo e o limite diário no contrato da Pluggy.

### Consequências positivas

- Os gastos aparecem sem a pessoa fazer nada, e o limite semanal fica certo.
- O custo fica sob controle: no máximo uma sincronização automática a cada 6 horas por conexão.

### Consequências negativas

- Compras de minutos atrás podem não aparecer, se a Pluggy ainda não as buscou.
- Uma trava abandonada bloqueia a sincronização automática por até 30 minutos.

## Links

- [ADR-005](005-categoria-opcional-e-caixa-a-classificar.md), [ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md)
