# ADR-029: Parcelas previstas na fatura aberta e "é a mesma compra?" no cartão ligado ao banco

- **Data**: 2026-11-18
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: cartões, faturas, open-finance, parcelas

## Contexto e problema

No cartão do Banco do Brasil ligado pela Pluggy, a fatura aberta de dezembro aparecia com três valores diferentes: um na tela de Cartões, outro na de Faturas e um terceiro no app do banco. Os dados de produção de 2026-11-18 mostraram três causas.

1. **Parcelas de compras antigas.** O BB só manda cada parcela pela Pluggy quando ela é lançada, no meio do ciclo. O app do banco já soma todas na fatura aberta. Em dezembro faltavam GOL 02/03 (R$ 160,97), SEPHORA IBIRA 02/02 (R$ 64,50) e AMAZON 07/09 (R$ 64,29), num total de R$ 289,76.
2. **Estorno.** A API já descontava estornos no total da tela de Cartões (ADR-027). A tela de Faturas somava só as despesas. A diferença era o estorno de R$ 24,04.
3. **Compra lançada à mão.** O cartão tinha compras lançadas à mão que eram as mesmas que vieram do banco. Na fatura de outubro, os três lançamentos manuais tinham par no banco:
   - "kitshampoo" 64,33 com AMAZON PARC 05/09 64,29;
   - "troca de óleo" 210 com RenatoApareci PARC 02/02 210;
   - "sephora" 25,48 com SEPHORA STORE PARC 25,48.

   Pela ADR-027 elas já ficavam fora do total, mas continuavam aparecendo como compras soltas, e as parcelas futuras delas seguiam lá.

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

- Com o print da fatura do BB, faltavam duas compras de 12/11: Ifd*aguia (R$ 55,21) e DL*google (R$ 35,99). Elas não estavam nem nos lançamentos nem na fila de revisão.
- O BB entrega compras em lotes com até 5,6 dias de atraso. O lote de 17/11 às 21h17 trouxe compras de 13 a 16/11. Como o sync anterior tinha sido às 20h38 e só buscava os últimos 4 dias (`RECONCILIATION_WINDOW_DAYS`), a busca começou em 13/11 e as compras de 12/11 ficaram de fora para sempre.
- A janela passa a ser de 10 dias.
- Uma janela maior traria de volta o que a pessoa descartou. Por isso entra a tabela `PluggyIgnoredTransaction`, que guarda o id do banco quando a pessoa desmarca a linha na revisão ou apaga um lançamento que veio do banco. O sync pula esses ids, como pula os que já existem.
- A migração `20261118120000_pluggy_ignored_transaction` só cria a tabela ([ADR-024](024-migrations-somente-aditivas.md)).

## Consequências

- A fatura aberta no app passa a bater com a do banco antes de as parcelas chegarem, e as duas telas mostram o mesmo total.
- Se o banco cancelar uma compra parcelada no meio, a previsão continua até a última parcela. O total fica maior que o real até a pessoa notar, porque não há um sinal da Pluggy que diga isso.
- Duas compras iguais no mesmo comerciante, com o mesmo valor e o mesmo número de parcelas, viram uma série só e a previsão conta só uma delas. É raro.
- `dismissedPaymentMatchIds` passa a guardar também chaves `series:…` de compras do banco.
- O que foi descartado antes desta mudança não tem registro. Uma linha desmarcada nos últimos 10 dias pode voltar uma vez para a revisão.
- Depois do deploy, o primeiro sync busca a partir de 10 dias antes do último e recupera as compras perdidas desse período.
