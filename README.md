# Domínio API

API do Domínio: planejamento financeiro pessoal e do casal. A pessoa planeja o mês, acompanha a semana e vê para onde foi o dinheiro. O front fica em [Dominio](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio), e a versão hospedada, em [dominio-fawn.vercel.app](https://dominio-fawn.vercel.app).

Node 22, Express, Prisma e PostgreSQL. As contas bancárias podem ser ligadas pela [Pluggy](https://pluggy.ai), com a credencial de cada pessoa.

## Uso e licença

O código é aberto para uso pessoal e não comercial, sob a [PolyForm Noncommercial 1.0.0](LICENSE): dá para estudar, modificar e hospedar para você e sua família, desde que o aviso de autoria seja mantido. Quem não quer cuidar de servidor, banco e chaves usa a versão hospedada. Uso comercial, incluindo oferecer o Domínio como serviço a terceiros, depende de autorização do autor.

## Rodar localmente

Precisa de Node 22 e Docker.

```bash
npm install
cp .env.example .env
```

No `.env`, preencha pelo menos:

- `POSTGRES_PASSWORD` e a mesma senha dentro do `DATABASE_URL`;
- `JWT_SECRET`, com 32 caracteres ou mais (`openssl rand -base64 48`);
- `PLUGGY_CREDENTIALS_ENCRYPTION_KEY`, com 32 bytes em base64 (`openssl rand -base64 32`).

Depois:

```bash
docker compose up -d db          # PostgreSQL na porta 5433
npx prisma migrate deploy        # cria as tabelas
npm run dev                      # http://localhost:3333
```

Para usar com o front, rode o [Dominio](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio) na porta 3001, que já está no `CORS_ORIGINS` padrão.

## Variáveis de ambiente

O `.env.example` traz todas, comentadas. A API valida as variáveis ao subir (`src/config/env.ts`) e não sobe se uma obrigatória faltar.

| Variável | Para quê | Padrão |
| --- | --- | --- |
| `DATABASE_URL` | Conexão com o PostgreSQL | obrigatória |
| `JWT_SECRET` | Assina os tokens de sessão (32 caracteres ou mais) | obrigatória |
| `PLUGGY_CREDENTIALS_ENCRYPTION_KEY` | Criptografa a credencial da Pluggy de cada pessoa (32 bytes em base64) | obrigatória |
| `JWT_EXPIRES_IN` | Validade da sessão | `7d` |
| `PORT` | Porta da API | `3333` |
| `CORS_ORIGINS` | Origens do front, separadas por vírgula | a versão hospedada e o localhost |
| `TRUST_PROXY` | Quantos proxies ficam na frente da API (no Render, 1) | `0` |
| `AI_KEYS_ENCRYPTION_KEY` | Criptografa a chave de IA que cada pessoa cola no assistente | vazio: assistente desligado |
| `ADMIN_EMAILS` | E-mails com acesso ao painel de admin (`/admin/*`) | vazio: ninguém |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push (`npm run vapid:generate` gera o par) | vazio: push desligado |
| `NOTIFICATIONS_JOB_ENABLED` | `true` liga o job de notificações dentro do processo | desligado |
| `CRON_SECRET` | Segredo da rota manual do job (header `x-cron-secret`) | vazio: a rota responde 503 |
| `API_PUBLIC_URL` | Endereço público da API, para o webhook da Pluggy e o MCP | vazio: sem webhook e sem MCP |
| `APP_PUBLIC_URL` | Endereço público do front, para a tela de aprovação do MCP | vazio: sem MCP |
| `DEMO_RATE_LIMIT_PER_HOUR` | Quantos demos um mesmo IP abre por hora | `5` |
| `SLOW_QUERY_MS` | A partir de quantos ms uma consulta vai para o log | `200` |

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento, recarrega ao salvar |
| `npm run build` | Compila para `dist/` |
| `npm test` | Testes de unidade (Vitest) |
| `npm run lint` | ESLint |
| `npm run check:debt` | knip (arquivo, export e dependência sem uso), lint e TODO ([ADR-035](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio/blob/main/docs/adr/035-checagem-de-debito-tecnico-no-ci.md)) |
| `npm run test:db:up` | Sobe o banco de teste (porta 5434) |
| `npm run test:db:migrate` | Aplica as migrations no banco de teste |
| `npm run test:int` | Testes de integração contra o banco de teste |
| `npm run test:db:down` | Derruba o banco de teste e apaga os dados |
| `npm run vapid:generate` | Imprime um par de chaves do Web Push |

## Arquitetura

Camadas separadas para testar a regra sem Express nem banco:

```mermaid
graph TD
    Client(Front) --> Routes(Rotas do Express)
    Routes --> Adapter(Adaptadores)
    Adapter --> Controller(Controllers)
    Controller --> Service(Services)
    Service --> Repository(Repositórios)
    Repository --> DB[(PostgreSQL / Prisma)]
```

| Pasta | O que tem |
| --- | --- |
| `src/routes` | Rotas e middlewares de cada uma |
| `src/adapters` | Traduzem Express para os controllers e middlewares |
| `src/controllers` | Entrada e saída de cada rota |
| `src/validators` | Esquemas zod do que chega |
| `src/services` | Regras de negócio |
| `src/repositories` | Acesso ao banco, atrás de interfaces (`src/types/protocols`) |
| `src/utils` | Regras puras: semana, plano, leitores de extrato, sugestões |
| `src/containers` | Injeção de dependência (tsyringe) |
| `src/assistant`, `src/mcp` | Assistente com IA e servidor MCP |
| `src/jobs` | Job de notificações |

As decisões de arquitetura e de produto ficam em [docs/adr](docs/adr/README.md), e as do front, no [docs/adr do Dominio](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio/tree/main/docs/adr).

## Operação

### Migrations e backfills

As migrations ficam em `prisma/migrations`, são só aditivas ([ADR-024](docs/adr/024-migrations-somente-aditivas.md)) e são aplicadas com `npx prisma migrate deploy`. Em produção quem roda é o CI, como descrito em [Publicação](#publicação).

Quando um campo novo depende de regra em TypeScript, o preenchimento das linhas antigas é um script à parte, rodado depois da migration. Os scripts usam o `DATABASE_URL` do ambiente, são idempotentes e podem ser interrompidos:

```bash
DRY_RUN=1 npm run backfill:merchant-key   # só conta o que faria
npm run backfill:merchant-key             # grava
npm run backfill:default-categories
```

### Publicação

A API roda no Render, a partir do `Dockerfile`, e quem publica é o job **Publica** do CI ([ADR-012](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio/blob/main/docs/adr/012-hospedagem-e-ordem-de-publicacao.md)). A cada merge na `main`, com os três checks verdes, ele:

1. aplica as migrations no banco de produção com `prisma migrate deploy`;
2. chama o deploy hook do Render, que publica a `main`.

Se a migration falha, o hook não é chamado e a versão no ar continua. Se outro merge entrou no meio, o run dele é quem publica.

Configuração, uma vez:

- **GitHub** → Settings → Environments → `production`: em *Deployment branches*, só a `main`. Segredos:
  - `DIRECT_URL`: endereço **direto** do banco, sem o pooler (veja *Pooler* abaixo);
  - `RENDER_DEPLOY_HOOK`: Render → serviço da API → Settings → Deploy Hook.
- **Render** → Settings → *Auto-Deploy*: **Off**. Ligado, o Render publicaria junto com o merge, antes da migration.

### Notificações push

Sem as variáveis `VAPID_*`, o push fica desligado (`GET /push/public-key` devolve `{ publicKey: null }`) e nada mais muda. Para ligar:

1. `npm run vapid:generate` e copie o par para `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`.
2. Defina `VAPID_SUBJECT=mailto:...` e `NOTIFICATIONS_JOB_ENABLED=true`.
3. O job roda dentro do processo da API (`src/jobs/notifications-scheduler.ts`), cerca de 30 s depois de subir e de hora em hora no minuto :05. Cada rodada gera uma linha `[notifications.job] ...` no log.
4. Em hospedagem que dorme sem tráfego (o Render grátis dorme após 15 min), um monitor chamando `GET /health` a cada 10 min mantém o job e o webhook da Pluggy funcionando ([ADR-026](docs/adr/026-job-de-notificacoes-na-api-e-api-acordada.md)).
5. Para rodar na hora, defina um `CRON_SECRET` longo e chame `POST /internal/notifications/run` com o header `x-cron-secret`.

O job é idempotente, só envia entre 8h e 21h de Brasília, respeita as preferências de cada pessoa e manda no máximo 3 avisos por pessoa por semana.

### Desempenho e banco

- **Logs de tempo.** Cada requisição gera uma linha `[req] GET /cards 200 312ms`, com o padrão da rota, sem query string nem corpo. Consulta acima de `SLOW_QUERY_MS` gera `[slow-query] 450ms SELECT ...`, só com o SQL, nunca os parâmetros. `SLOW_QUERY_MS=0` loga todas.
- **Pooler.** Com Neon ou outro PgBouncer, o `DATABASE_URL` da aplicação usa o endereço com pooler e `pgbouncer=true&connection_limit=10&pool_timeout=20`. As migrations usam o endereço direto (o segredo `DIRECT_URL` do CI), porque o PgBouncer em modo transação não aguenta o lock do Prisma Migrate.
- **Banco que dorme.** O `/health` não encosta no banco, e nenhuma rota pública encosta: assim ninguém acorda o banco de fora para gastar compute.

## Segurança

Achou uma falha? Relate em particular, como descrito em [SECURITY.md](SECURITY.md), e não numa issue pública.

## Contribuir

Commits, branches e PRs seguem o [CONTRIBUTING.md](CONTRIBUTING.md).
