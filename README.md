# Dominio API - Personal Finance Manager 🚀

Backend API para o ecossistema Dominio SaaS, um sistema avançado de gerenciamento de finanças pessoais focado em performance, segurança e suporte offline-first.

![Project Status](https://img.shields.io/badge/Status-Development-yellow)
![License](https://img.shields.io/badge/License-MIT-green)
![Version](https://img.shields.io/badge/Version-1.0.0-blue)

---

## 🛠 Quick Start

Para rodar o projeto localmente em menos de 2 minutos, siga os passos:

```bash
# 1. Clone o repositório
git clone <repo-url>
cd dominio-api

# 2. Instale as dependências
npm install

# 3. Suba o banco de dados (PostgreSQL) via Docker
docker compose up -d db

# 4. Sincronize o banco e gere o Prisma Client
npx prisma db push

# 5. Inicie o servidor em modo desenvolvimento
npm run dev
```

O servidor estará disponível em `http://localhost:3333`.

---

## 🏗 Arquitetura

O projeto utiliza **Clean Architecture** (Arquitetura Limpa) para garantir desacoplamento e facilidade de testes.

### Fluxo de Dados
```mermaid
graph TD
    Client(Cliente/Frontend) --> Routes(Express Routes)
    Routes --> Adapter(Route Adapter)
    Adapter --> Controller(Controllers)
    Controller --> UseCase(Services/UseCases)
    UseCase --> Repository(Repositories)
    Repository --> DB[(PostgreSQL / Prisma)]
```

### Estrutura de Pastas
```text
src/
├── adapters/       # Adaptadores para Express (Request/Response)
├── config/         # Configurações globais e env vars
├── containers/     # Injeção de Dependência (TSyringe)
├── controllers/    # Orquestradores de entrada e saída
├── repositories/   # Interface e implementação de acesso a dados
├── services/       # Lógica de Negócio (Use Cases)
├── presentation/   # Protocolos de apresentação
└── routes/         # Definições de rotas do Express
```

---

## 🔐 Variáveis de Ambiente

Crie um arquivo `.env` na raiz baseado no exemplo abaixo:

| Key | Description | Required | Default |
| :--- | :--- | :---: | :--- |
| `DATABASE_URL` | String de conexão PostgreSQL | **Y** | - |
| `JWT_SECRET` | Chave secreta para assinatura de tokens | **Y** | - |
| `PORT` | Porta onde a API será executada | N | `3333` |
| `JWT_EXPIRES_IN` | Tempo de expiração do token | N | `7d` |
| `ADMIN_EMAILS` | E-mails com acesso ao painel de admin (`/admin/*`), separados por vírgula | N | vazio (ninguém) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Par de chaves do Web Push (`npm run vapid:generate` imprime um par novo) | N | vazio (push desligado) |
| `VAPID_SUBJECT` | Contato exigido pelos serviços de push, ex: `mailto:voce@exemplo.com` | N | vazio (push desligado) |
| `NOTIFICATIONS_JOB_ENABLED` | `true` liga o job de notificações dentro do processo (de hora em hora) | N | desligado |
| `CRON_SECRET` | Segredo da rota manual do job (header `x-cron-secret`) | N | vazio (rota responde 503) |

---

## 📖 Índice de Funcionalidades

Acesse a documentação detalhada de cada módulo:

- [**Autenticação**](src/controllers/auth/README.md): Registro, Login e Segurança.
- [**Transações**](src/controllers/transactions/README.md): Gestão de lançamentos e transferências.
- [**Sincronização (Sync)**](src/controllers/sync/README.md): Sistema Bulk Sync para suporte offline.
- **Cartões & Categorias**: Gestão de ativos e organização.

---

## 🗃 Migrations e backfills

As migrations ficam em `prisma/migrations` e são aplicadas com
`npx prisma migrate deploy`.

### `merchantKey` (Fase 1 — registro sem atrito)

A migration `20261030120000_fase1_registro_sem_atrito` cria a coluna
`Transaction.merchantKey` vazia — a normalização do comerciante é código TS
(`src/utils/merchant-key.ts`), então o preenchimento das transações antigas é
um script à parte, rodado **depois** da migration:

```bash
DRY_RUN=1 npm run backfill:merchant-key   # só conta o que faria
npm run backfill:merchant-key             # grava (BATCH_SIZE=1000 por padrão)
```

O script usa o `DATABASE_URL` do ambiente, é idempotente (só mexe em linhas com
`merchantKey` nulo) e pode ser interrompido e rodado de novo. Transações novas
já são criadas com `merchantKey` pela própria API.

### Plano do mês e semana (Fases 2 e 3)

As migrations `20261101120000_fase2_planejamento` e
`20261101130000_fase3_semana_push` são só aditivas (tabelas novas, colunas
nullable ou com default constante). Não há backfill: os 4 grupos de categoria
padrão de cada conta são criados sob demanda pela API, na primeira vez que a
pessoa abre o plano/lista os grupos/cria uma categoria.

---

## 🔔 Notificações push (job de hora em hora)

Sem `VAPID_*` configuradas o push fica desligado (`GET /push/public-key`
devolve `{ publicKey: null }`) e nada mais muda. Para ligar:

1. `npm run vapid:generate` — só imprime um par novo; copie para
   `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` no serviço da API (a pública também
   vai pro front, mas ele pode buscá-la em `GET /push/public-key`).
2. Defina `VAPID_SUBJECT=mailto:...` e `NOTIFICATIONS_JOB_ENABLED=true`.
3. O job roda **dentro do processo da API** (`src/jobs/notifications-scheduler.ts`):
   uma vez ~30s depois de subir e de hora em hora no minuto :05. Cada rodada
   loga uma linha `[notifications.job] ...` (dá pra conferir nos logs do Render).
4. **Manter a API acordada** (Render free dorme após 15 min sem tráfego, e aí
   o timer para junto): configure um monitor gratuito (UptimeRobot,
   cron-job.org…) chamando `GET https://dominio-api.onrender.com/health` a cada
   10 min. Isso também garante que o webhook da Pluggy encontre a API acordada
   (ela espera só 10s). Ver [ADR-026](docs/adr/026-job-de-notificacoes-na-api-e-api-acordada.md).
5. Opcional, pra rodar na hora: defina um `CRON_SECRET` longo e aleatório
   (ex: `openssl rand -base64 32`) e chame:

   ```bash
   curl -fsS -X POST "https://dominio-api.onrender.com/internal/notifications/run" \
        -H "x-cron-secret: $CRON_SECRET"
   ```

O job é idempotente (cada aviso é registrado em `NotificationLog` por
pessoa + tipo + semana/mês antes de enviar), só envia entre 8h e 21h de
Brasília, respeita as preferências (`notificationPrefs` em `PUT /settings`) e
manda no máximo 3 avisos por pessoa por semana. Inscrições que respondem
404/410 são apagadas. Resposta: `{ configured, quietHours, usersEvaluated, sent }`.

## ⏱ Desempenho e banco (Neon)

- **Logs de tempo.** Cada requisição gera uma linha `[req] GET /cards 200 312ms`
  (sem query string nem corpo; `/health*` fica de fora). Consulta ao banco acima
  de `SLOW_QUERY_MS` (padrão 200) gera `[slow-query] 450ms SELECT ...`, só com o
  SQL e os placeholders, nunca os parâmetros. `SLOW_QUERY_MS=0` loga todas, o
  que é útil localmente pra contar quantas consultas uma tela faz.
- **Pooler do Neon.** Em produção, `DATABASE_URL` deve usar o endereço com
  `-pooler` no host (o painel do Neon mostra com "Connection pooling" ligado),
  com `pgbouncer=true&connection_limit=10&pool_timeout=20` no fim. As
  **migrations** (`prisma migrate deploy`) continuam usando o endereço
  **direto**, sem `-pooler`, porque o PgBouncer em modo transação não aguenta o
  lock que o Migrate usa.
- **Banco dormindo (de propósito).** O Neon desliga o banco depois de ~5 min
  parado, e a primeira consulta seguinte espera ele religar. Decidimos deixar
  assim pra economizar horas de compute: o monitor chama só `/health`, que não
  encosta no banco. `GET /health/db` faz um `SELECT 1` e devolve
  `{ status, dbMs }`, o que serve pra medir quanto o banco leva pra acordar.
  Não aponte o monitor pra ela, senão o banco nunca dorme.

---

## 🧪 Testes

O projeto utiliza **Vitest** para testes unitários e de integração.

```bash
npm run test          # Roda todos os testes
npm run test:coverage # Gera relatório de cobertura
```

---
> Desenvolvido com foco em alta fidelidade técnica e escalabilidade.
