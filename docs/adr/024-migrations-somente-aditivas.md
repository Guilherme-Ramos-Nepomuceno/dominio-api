# ADR-024: Migrations somente aditivas, com configurações como colunas com valor padrão

- **Data**: 2026-11-05
- **Revisado**: 2026-12-07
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

- Mudança em coluna existente só pode afrouxar, sem reescrever dados: `Transaction.categoryId` ([ADR-005](005-categoria-opcional-e-caixa-a-classificar.md)) e `SavingsGoal.cardId` ([ADR-032 (Dominio)](../../../Dominio/docs/adr/032-reserva-por-grupo-sem-cartao.md)) passaram a aceitar nulo.
- Toda migration só **adiciona**: tabela nova, coluna anulável ou coluna com padrão constante, que no Postgres 11+ não reescreve a tabela. Nenhuma altera ou apaga dados existentes.
- Preferências viram colunas no dono natural:
  - `Setting.weekCarryOver` e `Setting.dismissedRuleKeys`
  - `Family.coupleSplitMode`
- Enumerações simples usam `TEXT` com padrão, validado na API, para evitar `ALTER TYPE`.
- As migrations vão para produção pelo CI, ao entrar na `main`, antes de o Render publicar a API. Uma migration que falha barra a publicação, e a versão no ar segue funcionando. Ordem de publicação e mecanismo: [ADR-012 (Dominio)](../../../Dominio/docs/adr/012-hospedagem-e-ordem-de-publicacao.md).

### Consequências positivas

- Deploy sem janela de manutenção e com rollback simples do código.
- A versão anterior do front continua funcionando com o banco novo.

### Consequências negativas

- Colunas e tabelas antigas se acumulam, porque remover exige uma decisão à parte.
- `TEXT` no lugar de enum tira a garantia do banco sobre os valores.

## Links

- [ADR-018](018-sobra-da-semana-configuravel.md), [ADR-019](019-divisao-das-contas-do-casal.md), [ADR-020](020-regras-sugeridas-pelo-historico.md)
