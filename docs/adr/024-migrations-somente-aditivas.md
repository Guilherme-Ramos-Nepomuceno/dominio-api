# ADR-024: Migrations somente aditivas, com configurações como colunas com valor padrão

- **Data**: 2026-11-05
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: banco, deploy

## Contexto e problema

O app já tem dados reais em produção e o front é publicado separado da API. Cada fase (planejamento, semana, categorização, casal) trouxe tabelas e preferências novas. Uma migration que renomeia, apaga ou reescreve dados exigiria uma janela de manutenção e coordenação entre os dois deploys.

## Opções consideradas

- Migrations só aditivas, com preferências em colunas com valor padrão
- Tabela genérica de preferências (chave e valor)
- Migrations livres, com backfill e janela de manutenção

## Decisão

- Vale desde as migrations das fases 1 a 4 (`fase2_planejamento`, `fase3_semana_push`, `fase4_categorizacao`); a única mudança em coluna existente foi `Transaction.categoryId` deixar de ser obrigatória ([ADR-005](005-categoria-opcional-e-caixa-a-classificar.md)), o que também não reescreve dados.
- Toda migration só **adiciona**: tabela nova, coluna anulável ou coluna com padrão constante, que no Postgres 11+ não reescreve a tabela. Nenhuma altera ou apaga dados existentes.
- Preferências viram colunas no dono natural:
  - `Setting.weekCarryOver` e `Setting.dismissedRuleKeys`
  - `Family.coupleSplitMode`
- Enumerações simples usam `TEXT` com padrão, validado na API, para evitar `ALTER TYPE`.
- Ordem de publicação: **rodar as migrations da API antes** de publicar o front que usa os campos novos (roteiro completo no [ADR-012 (Dominio)](../../../Dominio/docs/adr/012-hospedagem-e-ordem-de-publicacao.md)).
- Funcionalidade nova só vai para produção depois de compilar e testar localmente por completo. Scripts de correção de dados podem rodar quando preciso.

### Consequências positivas

- Deploy sem janela de manutenção e com rollback simples do código.
- A versão anterior do front continua funcionando com o banco novo.

### Consequências negativas

- Colunas e tabelas antigas se acumulam, porque remover exige uma decisão à parte.
- `TEXT` no lugar de enum tira a garantia do banco sobre os valores.

## Links

- [ADR-018](018-sobra-da-semana-configuravel.md), [ADR-019](019-divisao-das-contas-do-casal.md), [ADR-020](020-regras-sugeridas-pelo-historico.md)
