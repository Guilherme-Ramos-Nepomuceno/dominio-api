# ADR-027: Fatura aberta como "a pagar" do cartão e pendências reconhecidas pelo pagamento no banco

- **Data**: 2026-11-14
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: cartões, faturas, pendências, open-finance

## Contexto e problema

**Cartões.** O valor ao lado de cada cartão era o limite em uso informado pelo banco. Esse número soma a fatura fechada que ainda não venceu, a fatura aberta e as parcelas futuras, então não é o valor de nenhuma fatura. O link do cartão abria o mês selecionado no app, não a fatura aberta: em novembro, um cartão que fecha dia 1 já está na fatura de dezembro. Além disso, em cartão ligado ao banco, um lançamento manual somava junto com os do banco. Se a mesma compra viesse do banco, ela contava duas vezes.

**Pendências.** Contas a pagar já pagas pelo banco continuavam em aberto. O pagamento entrava como um gasto separado. Com os dados reais de 2026-11-14, foram encontrados quatro casos: "Produto caixa" pago como "PREV CAIXA", "Habitação taxa de obra" como "DEBITO PRESTACAO HAB" e "Itbi" como "PAG BOLETO CONSTRUTORA MODELO". O sync da Pluggy não comparava com pendências. Mesmo que comparasse pelo nome, como faz a importação de extrato, não teria casado nenhum desses.

## Opções consideradas

- **Valor do cartão**: o limite em uso que o banco informa (como era) não é o valor de nenhuma fatura. A fatura aberta é o que a pessoa vai pagar no próximo vencimento (escolhida).
- **Pendência paga pelo banco**: casar pelo nome, como faz a importação de extrato, não casaria nenhum dos quatro casos reais. Casar por conta, valor e data, com o nome só como reforço, é a opção escolhida, e sempre com confirmação.

## Decisão

### Fatura aberta

- A fatura aberta é a que recebe uma compra feita hoje (`InvoiceService.resolveInvoiceForDate`).
- `GET /cards` devolve `openInvoice` em cada cartão de crédito: ano/mês, fechamento, vencimento, `total`, `registered`, `awaitingReview` e `manualExcluded`.
- Em cartão ligado ao banco, o total da fatura soma o que tem `externalId` mais a fila de revisão do ciclo. Lançamento manual fica fora do total e é informado à parte. A mesma regra vale para o "registrado" das faturas fechadas pelo banco.
- Na tela de Cartões, cada cartão mostra a sua fatura aberta. O topo mostra "A pagar nos cartões", a soma de todas elas. A barra continua sendo o limite em uso do banco.
- O link do cartão abre `/invoices?card=…&month=AAAA-MM`. Ao sair da tela de faturas, o mês do app volta ao que estava.

### Pendência paga pelo banco

- A regra fica em `utils/pending-payment-match.ts`: mesma conta, mesmo valor e data até 5 dias do vencimento. Com valor diferente, só casa se o nome também bater e a diferença for de até 15%. Pendência sem conta exige nome parecido ou valor exato até 2 dias do vencimento. O pareamento é um para um.
- Na tela de pendentes (`GET /transactions/pending/payment-matches`), a sugestão aparece na própria conta, com "É esse, dar baixa" e "Não é".
  - "É esse" (`POST /transactions/:id/settle-with-payment`) dá baixa na pendência com valor, data, conta e `externalId` do banco e apaga o lançamento duplicado, numa transação só.
  - "Não é" fica guardado em `Transaction.dismissedPaymentMatchIds`.
- Na revisão do banco, a linha que casa com uma pendência reaproveita a pergunta de "já registrada" (`matchedManualTransactionId`), agora com `matchedManualTransactionStatus = PENDING`. "Sim" dá baixa na pendência em vez de criar outro gasto. Só vale para movimento de conta, nunca para compra no cartão de crédito.
- Nada recebe baixa sem confirmação.

## Consequências

- O número do cartão passa a bater com o que a pessoa vai pagar no próximo vencimento. O total devido ao banco continua visível na barra de limite.
- Cada `GET /cards` faz algumas consultas a mais por cartão de crédito e pode criar a fatura aberta sob demanda, como as outras telas já faziam.
- Lançamento manual em cartão ligado ao banco continua existindo, mas não muda a fatura. Para entrar na conta, ele precisa vir do banco.
- A migração `20261114120000_pending_payment_match` só adiciona uma coluna ([ADR-024](024-migrations-somente-aditivas.md)).

## Links

- [ADR-024](024-migrations-somente-aditivas.md), [ADR-025](025-conexao-pluggy-pelo-widget-e-webhook.md), [ADR-029](029-parcelas-previstas-e-mesma-compra-a-mao.md)
