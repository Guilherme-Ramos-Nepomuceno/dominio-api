# ADR-009: Eventos de produto em tabela própria, com tela de admin restrita

- **Data**: 2026-10-30
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: métricas, banco, segurança

## Contexto e problema

O PRD define metas de retenção semanal, meses planejados, check-ins, caixa zerada e acerto da sugestão. O app só tinha o Vercel Analytics, que conta visitas de página e não eventos de produto. Sem medir, não dá para saber se a mudança de conceito funcionou.

## Opções consideradas

- Tabela própria na API, com uma tela de admin
- Vercel Analytics com eventos personalizados (plano pago)
- PostHog ou outra ferramenta de terceiros

## Decisão

- Nova tabela `ProductEvent` (usuário, nome do evento, propriedades em JSON, data), alimentada por `POST /events`. Exemplos de evento: `plan_confirmed`, `week_viewed` e `inbox_cleared`.
- `GET /admin/metrics` e a rota `/admin` do front ficam liberadas **só para os e-mails listados em `ADMIN_EMAILS`**. A tela mostra:
  - as métricas semana a semana;
  - o funil de ativação;
  - a caixa média e o acerto das sugestões;
  - a saúde da Pluggy;
  - os eventos recentes, com filtro.
- A tela mostra só números agregados e nomes de eventos, **nunca** valores ou descrições de transações.
- Os eventos ficam 12 meses e depois são apagados (retenção no [ADR-039](039-dados-de-quem-usa.md)).

### Consequências positivas

- Sem custo e sem mandar dados financeiros a terceiros.
- O funil é calculado direto sobre os dados do app.

### Consequências negativas

- Funil, coortes e gráficos são feitos à mão, sem os recursos de uma ferramenta de produto.
- Para mudar quem é admin, é preciso mudar a variável de ambiente e fazer redeploy.

## Links

- PRD "Domínio: do registro ao planejamento", seção Objetivos e métricas
- [PRD-002 (Dominio)](../../../Dominio/docs/prd/002-abertura-ao-publico.md), seção 5.8 (retenção)
