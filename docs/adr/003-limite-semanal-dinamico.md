# ADR-003: Limite semanal dinâmico, calculado a partir do planejado variável

- **Data**: 2026-10-30
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: regra-de-negócio, cálculo

## Contexto e problema

Um plano mensal é abstrato demais para o dia a dia. A pergunta que traz a pessoa de volta toda semana é "quanto ainda posso gastar até domingo?". O número precisa se ajustar ao que foi gasto de fato, sem a pessoa refazer contas.

## Opções consideradas

- Limite recalculado no início de cada semana pelos dias restantes do período
- Mês dividido em 4 semanas iguais e fixas
- Só um alerta quando o mês estoura

## Decisão

Limite da semana:

```
(variável planejado − variável gasto antes da semana) ÷ dias restantes do período × dias da semana dentro do período
```

- Essa é a regra padrão (`MONTH`). Quem prefere que o estouro fique na semana em que aconteceu usa o modo `WEEK` ([ADR-018](018-sobra-da-semana-configuravel.md)).
- O cálculo por dias resolve as semanas quebradas na virada do mês. Durante a semana o limite fica fixo, e o disponível é o limite menos o gasto na semana.
- **Entra:** o planejado variável dos grupos com `countsInWeeklyLimit` (por padrão, Essenciais e Estilo de vida) e os gastos **sem categoria**, para que não classificar não vire um jeito de esconder gasto.
- **Fica de fora:** o comprometido, os Desejos, o Futuro e as categorias fora dos totais.
- **Crédito** conta na semana da compra, não no vencimento da fatura: o limite mede o consumo.
- O início da semana segue `firstDayOfWeek`.
- Na conta do casal, o limite próprio vem desligado (`MonthPlan.weeklyLimitEnabled`), e cada pessoa tem o seu.
- Rota `GET /plans/:ano/:mes/week`, com cálculo em `src/utils/week-calculator.ts`. Nada é salvo.

### Consequências positivas

- Um número só, que se corrige sozinho: estourar numa semana reduz as seguintes.
- O valor sempre bate com os lançamentos, porque é derivado deles.

### Consequências negativas

- No modo padrão, quem estoura cedo vê as semanas seguintes encolherem.
- Sem plano confirmado, o cálculo depende do `spendingGoal` como aproximação.

## Links

- [ADR-001 (Dominio)](../../../Dominio/docs/adr/001-de-registro-para-planejamento.md), [ADR-004](004-inicio-do-mes-configuravel.md)
