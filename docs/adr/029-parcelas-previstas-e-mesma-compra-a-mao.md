# ADR-029: Parcelas previstas na fatura aberta e "é a mesma compra?" no cartão ligado ao banco

- **Data**: 2026-11-18
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: cartões, faturas, open-finance, parcelas

## Contexto e problema

No cartão do Banco do Brasil ligado pela Pluggy, a fatura aberta de dezembro aparecia com três valores diferentes: um na tela de Cartões, outro na de Faturas e um terceiro no app do banco. Os dados de produção de 2026-11-18 mostraram três causas.

1. **Parcelas de compras antigas.** O BB só manda cada parcela pela Pluggy quando ela é lançada, no meio do ciclo, e o app do banco já soma todas na fatura aberta. Em dezembro faltavam três parcelas (R$ 289,76).
2. **Estorno.** A tela de Cartões descontava o estorno (ADR-027), e a de Faturas não.
3. **Compra lançada à mão.** Os três lançamentos manuais da fatura de outubro tinham par no banco ("sephora" 25,48 com SEPHORA STORE PARC 25,48, por exemplo). Pela ADR-027 eles já ficavam fora do total, mas continuavam aparecendo, com as parcelas futuras.

## Opções consideradas

- **Parcelas**: esperar cada parcela chegar do banco (como era) deixa a fatura aberta abaixo da do banco por semanas. Prever a partir da última parcela que chegou, sem gravar nada (escolhida), corrige sozinho quando a parcela de verdade chega.
- **Compra lançada à mão**: deixá-la fora do total (ADR-027) não basta, porque ela e as parcelas futuras dela continuam na lista. Juntar com a compra do banco, sempre com confirmação, foi a opção escolhida.
- **Compra atrasada**: aumentar a janela sem lembrar o que a pessoa descartou traria de volta o que ela já tinha tirado. A janela de 10 dias vem junto com a lista de ids ignorados.

## Decisão

### Parcela prevista

- O cálculo fica em `utils/card-installments.ts`. Parcela é reconhecida só com a palavra "parc"/"parcela" ("PARC 06/09" em qualquer ponto da descrição). Número solto no fim pode ser data.
- Mesma compra parcelada = mesmo comerciante (descrição sem o trecho da parcela), mesmo número de parcelas e valor de parcela igual com até R$ 0,10 de diferença. O banco arredonda: R$ 482,90 em 3x vira 160,97 + 160,96 + 160,97.
- A previsão parte da última parcela que chegou de cada compra. Se a 06/09 está na fatura de novembro, a 07/09 cai em dezembro, a 08/09 em janeiro, e assim por diante.
- Só se prevê da fatura aberta em diante. Fatura fechada tem o que o banco cobrou de fato.
- É calculado na leitura, sem gravar nada. Quando a parcela de verdade chega, ela vira a última e a prevista some sozinha.
- Só para cartão ligado ao banco. No cartão manual, cada parcela já é uma transação.
- `openInvoice.projected` entra no total da tela de Cartões. `GET /cards/:cardId/invoices/:year/:month` devolve `projectedInstallments`, que a tela de Faturas lista como "Parcela 7/9 · prevista".

### Estorno nas duas telas

- A tela de Faturas passa a descontar o estorno que veio do banco, com a mesma regra da API: entrada com `externalId` cuja categoria não é `excludedFromTotals`, o que deixa de fora pagamento de fatura e transferência.
- O estorno aparece na lista com valor negativo.

### "É a mesma compra?"

- Compra lançada à mão e compra do banco na mesma fatura, com valor até R$ 0,10 de diferença ou nome parecido e até 15% de diferença, viram uma sugestão. O pareamento é um para um, com uma sugestão por série lançada à mão.
- `GET /cards/:id/manual-bank-matches` lista as sugestões. A tela de Faturas mostra "Parece a mesma compra" com "É a mesma, juntar" e "Não é".
- "É a mesma" (`POST /transactions/:id/merge-with-bank`) trata a série inteira dos dois lados, numa transação só: as compras do banco ficam com o nome e a categoria da pessoa, e as parcelas lançadas à mão são apagadas. As parcelas futuras passam a vir da série do banco, como previstas.
- "Não é" (`POST /transactions/:id/dismiss-bank-match`) guarda a série do banco em `dismissedPaymentMatchIds` de cada parcela à mão.
- Nada é juntado sem confirmação.

### Compra que o banco manda atrasada

- O BB entrega compras em lotes com até 5,6 dias de atraso. Com uma janela de 4 dias, duas compras de 12/11 ficaram de fora para sempre.
- A janela de busca (`RECONCILIATION_WINDOW_DAYS`) é de 10 dias.
- Uma janela maior traria de volta o que a pessoa descartou. Por isso entra a tabela `PluggyIgnoredTransaction`, que guarda o id do banco quando a pessoa desmarca a linha na revisão ou apaga um lançamento que veio do banco. O sync pula esses ids, como pula os que já existem.
- A migração `20261118120000_pluggy_ignored_transaction` só cria a tabela ([ADR-024](024-migrations-somente-aditivas.md)).

## Consequências

- A fatura aberta no app passa a bater com a do banco antes de as parcelas chegarem, e as duas telas mostram o mesmo total.
- Se o banco cancelar uma compra parcelada no meio, a previsão continua até a última parcela. O total fica maior que o real até a pessoa notar, porque não há um sinal da Pluggy que diga isso.
- Duas compras iguais no mesmo comerciante, com o mesmo valor e o mesmo número de parcelas, viram uma série só e a previsão conta só uma delas. É raro.
- `dismissedPaymentMatchIds` passa a guardar também chaves `series:…` de compras do banco.

## Links

- [ADR-024](024-migrations-somente-aditivas.md), [ADR-027](027-fatura-aberta-e-pendencias-pagas-pelo-banco.md)
