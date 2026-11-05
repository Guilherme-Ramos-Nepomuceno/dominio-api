# ADR-005: Categoria opcional no lançamento e caixa de entrada "A classificar"

- **Data**: 2026-10-30
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: produto, banco

## Contexto e problema

Todo lançamento exigia categoria, no banco (`Transaction.categoryId` não nulo) e no formulário, e a lista era longa. Diante de tantas escolhas, a pessoa adiava o registro e depois desistia de registrar tudo. Na importação e na Pluggy, nada podia ser confirmado sem classificar antes, e esse era o maior gargalo. Sem registro, o plano e o limite semanal perdem a base.

## Opções consideradas

- Categoria opcional, com uma caixa de entrada para classificar depois
- Categoria "Outros" obrigatória como padrão
- Manter a categoria obrigatória e só melhorar a sugestão

## Decisão

- `Transaction.categoryId` passa a ser **opcional**. Registrar exige só o valor; conta e data vêm preenchidas.
- O que chega sem categoria (registro rápido, importação ou Pluggy) vai para **A classificar**:
  - Os lançamentos são agrupados pelo comerciante (`merchantKey`), com a sugestão já selecionada.
  - Dá para classificar em lote (`GET /transactions/inbox`, `POST /transactions/categorize`).
- Um contador neutro aparece na Home e na navegação. Não é um aviso vermelho.
- Sem categoria conta no limite semanal e aparece como uma fatia cinza nos relatórios.
- No Fechamento, classificar o que ficou é o primeiro passo.
- A entrega começou por aqui, porque o resto só funciona com quase tudo registrado.

### Consequências positivas

- Registrar nunca trava, e importar não exige classificar tudo antes.
- Gera os dados de que a categorização automática precisa para aprender (ADR-006).

### Consequências negativas

- Todo uso de `categoryId` no front e na API teve de tratar o valor nulo.
- A caixa pode virar um depósito que nunca é zerado. Sugestão pré-selecionada, lote e o passo no fechamento reduzem esse risco.

## Links

- [ADR-006](006-categorizacao-em-servico-unico.md), [ADR-003](003-limite-semanal-dinamico.md)
