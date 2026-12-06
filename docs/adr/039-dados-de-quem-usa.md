# ADR-039: Dados de quem usa: exportar, sair do casal, excluir a conta, sessões e retenção

- **Data**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: LGPD, segurança, dados, casal
- **Repositórios**: dominio-api + Dominio
- **Origem**: [PRD-002 (Dominio)](../../../Dominio/docs/prd/002-abertura-ao-publico.md), seções 5.1 e 5.4 a 5.8

## Contexto e problema

A LGPD vale a partir do primeiro cadastro de outra pessoa, cobrando ou não. Antes deste ADR:

- **Exclusão sem botão e sem teste.** `DELETE /users/me` existia, mas não havia botão nem teste. A rota usava a conta ativa, então um membro do casal apagava a conta do casal inteira.
- **Sem saída do casal.** Não havia como sair, e só abrir o link do convite já compartilhava os dados pessoais.
- **Sem exportação** dos dados.
- **Sessão sem revogação.** Um token valia 7 dias, sem como revogar.
- **Histórico de uso** guardado para sempre.

## Fatores de decisão

- A pessoa controla os próprios dados sem pedir nada ao autor.
- Excluir é excluir: nenhuma linha ligada à pessoa sobra.
- Ninguém perde acesso nem dado de outra pessoa por engano.

## Opções consideradas

- **Pedidos de dados por e-mail ao autor**: não escala e depende de um endereço que ainda não existe. **Tudo pelo app, em Configurações** (escolhida).
- **Sessão**:
  - JWT sem estado, como era: não dá para revogar;
  - token em cookie `httpOnly`: depende de domínio próprio, porque front e API estão em domínios diferentes, e fica para depois;
  - **versão do token no usuário** (escolhida): custa uma leitura por requisição.
- **Exportação**:
  - só a conta pessoal: deixaria de fora quem usa a conta do casal;
  - **a conta ativa, pessoal ou do casal** (escolhida). O parceiro, que só pode ler, nunca entra.

## Decisão

### Excluir a conta

- **Pelo app.** Configurações → "Excluir minha conta" explica o que some, pede a senha e chama `DELETE /users/me` com a senha. Depois, a pessoa volta para a página pública.
- **Vale para quem fez login** (`baseUserId`), nunca para a conta ativa.
- **Ordem**:
  1. apaga o webhook e os itens na Pluggy da pessoa, por tentativa: uma falha só fica no log, sem dado pessoal;
  2. sai do casal, com a regra abaixo;
  3. apaga o usuário em cascata.

### Sair do casal

- **`POST /family/leave`**, em Configurações → Casal. Quem sai deixa de ver e de ser visto na hora.
- **A conta do casal** fica com o membro que resta. Se não resta ninguém, somem a conta `COUPLE`, a `Family`, os convites e os acertos.
- **O convite** só é aceito no toque em "Aceitar convite". A tela diz que a outra pessoa vai ver as transações, os cartões e as reservas pessoais, só para leitura, e que dá para sair quando quiser.

### Exportar os dados

- **`GET /users/me/export`** devolve um JSON da conta ativa: a pessoal ou, com ela selecionada, a do casal, sem o e-mail interno.
- **As credenciais da Pluggy nunca entram**, nem criptografadas. Os itens conectados entram só com o nome da instituição e a data. Do assistente, entram a conexão (sem a chave) e as conversas ([ADR-036 (Dominio)](../../../Dominio/docs/adr/036-assistente-com-ia-e-conexao-por-mcp.md)).
- **No máximo 3 exportações por hora** por pessoa.

### Sessões

- **O JWT carrega a versão do token** (`User.tokenVersion`), e o `AuthMiddleware` recusa versão diferente. Token sem versão vale como 0.
- **"Sair de todos os aparelhos"** (`POST /auth/logout-all`) sobe a versão. Isso também derruba os acessos por MCP ([ADR-040 (Dominio)](../../../Dominio/docs/adr/040-conexao-de-outras-ias-por-mcp.md)). Quando existir troca de senha, ela também precisa subir a versão.

### Retenção

A cada rodada do job ([ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md)), são apagados:

- eventos de uso com mais de 12 meses;
- avisos enviados com mais de 90 dias;
- contas demo com mais de 24 h ([ADR-038 (Dominio)](../../../Dominio/docs/adr/038-entrada-demo-e-primeiro-uso.md)).

Os prazos ficam em `src/utils/retention.ts` e mudam junto com o texto da política de privacidade.

### Dado pessoal novo

Toda tabela nova com dado de uma pessoa decide, no mesmo PR:

- se entra na exportação;
- quando some;
- o que muda na política de privacidade.

## Confirmação

- `account-deletion.int.spec.ts` cobre a pessoa sozinha, a pessoa em casal e o último membro do casal. Depois de cada caso, nenhuma tabela pode ter linha ligada ao usuário.
- `data-export.int.spec.ts` lista todo model do schema que tem `userId` e exige que cada um tenha lugar na exportação. Um model novo quebra o teste até a decisão ser tomada.
- `leave-family.int.spec.ts` e `retention-and-demand.int.spec.ts`.

## Consequências

### Positivas

- Excluir, exportar e sair do casal não dependem do autor.
- Um token vazado deixa de valer com "Sair de todos os aparelhos".
- A tabela nova que esquecer a exportação quebra o teste, em vez de passar despercebida.

### Negativas

- Uma leitura do `User` a mais em cada requisição autenticada.
- A limpeza na Pluggy é por tentativa: se falhar, o item continua na conta Pluggy da pessoa até ela apagar por lá.
- O token continua no `localStorage` até existir domínio próprio para o cookie `httpOnly`.
- A retenção depende de o job estar ligado (`NOTIFICATIONS_JOB_ENABLED=true`).

## Links

- [ADR-011](011-endurecimento-de-seguranca-da-api.md), [ADR-019](019-divisao-das-contas-do-casal.md), [ADR-024](024-migrations-somente-aditivas.md), [ADR-026](026-job-de-notificacoes-na-api-e-api-acordada.md)
- [ADR-038 (Dominio)](../../../Dominio/docs/adr/038-entrada-demo-e-primeiro-uso.md), [PRD-002 (Dominio)](../../../Dominio/docs/prd/002-abertura-ao-publico.md)
