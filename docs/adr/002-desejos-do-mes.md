# ADR-002: Desejos do mês como lista priorizada que consome a margem livre

- **Data**: 2026-10-30
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: produto, banco

## Contexto e problema

Cortar gasto sem um destino não se sustenta. "Gaste menos com delivery" não oferece um comportamento novo no lugar. O plano do mês (ADR-001) mostra a margem livre, mas faltava o que fazer com ela.

## Opções consideradas

- Lista de desejos **deste mês**, por prioridade, consumindo a margem livre
- Usar só os objetivos (`Goal`), que já existiam e são de longo prazo
- Uma lista de compras livre, sem relação com o plano

## Decisão

- Nova tabela `Wish`: nome, valor estimado, categoria opcional, prioridade, status (`OPEN`, `BOUGHT`, `POSTPONED`, `GOAL`, `REMOVED`), vezes adiado, link, `transactionId` e `goalId`.
- A lista consome a margem livre de cima para baixo e marca cada desejo como "cabe este mês", "faltam R$ X" ou "ainda não cabe".
  - Reduzir o planejado de uma categoria atualiza a lista na hora. Esse é o momento de substituir um hábito por outro.
- **Comprei**: vincula uma transação de valor parecido ou cria uma nova, e o valor real substitui o estimado.
- **Virada do mês**: cada desejo não comprado pede uma decisão no Fechamento: adiar, virar objetivo ou remover. Depois de 3 adiamentos, o app sugere virar objetivo.
- Um desejo pode ser "do casal". Aparece na conta do casal e consome o plano do casal.
- Rotas: `/wishes`, `PATCH /wishes/reorder`, `/wishes/:id/buy` e `/wishes/:id/decision`.

### Consequências positivas

- Dá sentido ao corte: "se gastar R$ 150 a menos, o fone entra".
- A virada do mês força uma decisão, e a lista não vira um depósito.

### Consequências negativas

- O desejo convive com o objetivo, o que pode confundir quem começa. O critério é que desejo é "neste mês" e objetivo é longo prazo.
- O vínculo com a transação é sugerido por valor e data, e pode errar.

## Links

- [ADR-001 (Dominio)](../../../Dominio/docs/adr/001-de-registro-para-planejamento.md)
