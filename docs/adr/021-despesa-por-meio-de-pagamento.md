# ADR-021: Gasto do mês soma débito e crédito, com detalhe separado por meio

- **Data**: 2026-11-05
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: regra-de-negócio, produto

## Contexto e problema

Não estava claro se o gasto do mês somava débito e crédito. O detalhe de despesas também não mostrava o tipo de gasto, como o detalhe do crédito já mostrava. Para o plano do mês, o meio de pagamento não muda nada: o dinheiro foi gasto do mesmo jeito. Para entender o próprio comportamento, a pessoa quer ver os dois separados.

## Opções consideradas

- Um total que soma os dois meios, com filtro Tudo, Débito e Crédito no detalhe
- Totais separados, sem soma
- Contar o crédito só quando a fatura é paga

## Decisão

- O gasto do mês e da semana considera débito (inclusive Pix e boleto) e crédito, na data da compra, a mesma regra do limite semanal ([ADR-003](003-limite-semanal-dinamico.md)).
- O detalhe de despesas tem o filtro **Tudo, Débito e Crédito** (`income-expense-cards.tsx`), e a mesma barra do mês soma os dois.
- A fatura paga não conta de novo: o pagamento da fatura não é despesa.

### Consequências positivas

- O plano reflete o consumo real, sem esperar a fatura fechar.
- A pessoa vê quanto do mês foi no cartão.

### Consequências negativas

- O saldo da conta e o gasto do mês não batem enquanto a fatura não é paga, o que pode confundir.
- Pagamentos de fatura classificados errado como despesa contariam em dobro.

## Links

- [ADR-013 (Dominio)](../../../Dominio/docs/adr/013-pagina-corrida-sem-cartoes.md)
