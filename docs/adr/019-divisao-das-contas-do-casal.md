# ADR-019: Divisão das contas fixas do casal em três modos, com acerto só registrado

- **Data**: 2026-11-05
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: regra-de-negócio, família, banco

## Contexto e problema

Na conta do casal, os gastos marcados como "do casal" apareciam somados, mas não havia como dizer quem paga o quê. Casais dividem de jeitos diferentes: juntam tudo, dividem na proporção do salário ou meio a meio. Também era preciso saber quem deu baixa numa conta e quanto um deve ao outro no fim do mês.

## Opções consideradas

- Três modos fixos, configurados na família, e acerto apenas registrado
- Divisão livre por porcentagem
- Mover dinheiro entre as contas pelo app (Open Finance)

## Decisão

- Nova coluna `Family.coupleSplitMode`, com padrão `TOGETHER`:
  - `TOGETHER`: a renda dos dois paga as contas, e o que sobra é dividido igual.
  - `PROPORTIONAL`: cada um paga na proporção da sua renda líquida e fica com o que sobra.
  - `HALF`: cada um paga metade.
- **Renda** é a renda líquida, sem transferências. **Fixa** é toda despesa recorrente ou parcelada. Mesada ficou de fora.
- Qualquer um dos dois pode dar baixa. Uma coluna nova, `Transaction.paidByUserId`, guarda quem pagou. Nulo significa que pagou o dono.
- Um imprevisto entra no mês em que aparece, sem ir para o mês seguinte.
- O acerto fica numa tabela nova, `CoupleSettlement` (mês, de quem, para quem, valor). Ela só registra: o app não move dinheiro. Vários acertos no mesmo mês somam.
- A mudança está na migration `20261106120000_couple_split_mode`. O cálculo fica no front, em `lib/couple-split.ts` (com testes). O acerto só aparece a partir de R$ 1.

### Consequências positivas

- Cobre os três jeitos comuns de dividir sem uma tela de configuração complexa.
- Cada um vê o plano do outro e o acerto do mês.

### Consequências negativas

- O cálculo da divisão está no front. Outro cliente, como um app nativo, teria de reimplementar.
- Família com mais de duas pessoas não é considerada.
- Um acerto registrado errado só se corrige com um novo registro.

## Links

- [ADR-022 (Dominio)](../../../Dominio/docs/adr/022-logica-pura-testavel-e-mvvm.md), [ADR-024](024-migrations-somente-aditivas.md)
