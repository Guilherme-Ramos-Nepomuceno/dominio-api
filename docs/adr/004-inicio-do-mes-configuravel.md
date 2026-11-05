# ADR-004: Mês do plano começa no dia configurado pela pessoa

- **Data**: 2026-10-30
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: regra-de-negócio, banco

## Contexto e problema

Muita gente recebe no dia 5, ou no quinto dia útil, e não no dia 1. Um plano que vai do dia 1 ao dia 30 mistura dois salários e deixa a torre e o limite semanal sem sentido para essa pessoa.

## Opções consideradas

- Configuração "Meu mês começa no dia" (1 a 31)
- Sempre o mês do calendário
- Período livre por plano, com início e fim escolhidos a cada mês

## Decisão

- Nova coluna `Setting.monthStartDay`, com padrão 1. Em meses mais curtos, vale o último dia.
- O `MonthPlan` guarda `periodStart` e `periodEnd` e continua único por usuário, ano e mês (o mês em que o período começa).
- Torre, desejos, limite semanal, fechamento e os filtros de mês da Home e da Bússola usam o mesmo período, para os números baterem entre as telas.
- Faturas de cartão continuam no ciclo do próprio cartão.
- O cálculo do período fica em `src/utils/plan-period.ts`.

### Consequências positivas

- O plano acompanha o salário de verdade.
- Uma regra só de período, usada por todas as telas.

### Consequências negativas

- Toda tela com filtro de mês precisou passar a usar o período configurado. Uma tela esquecida mostra números diferentes.
- Trocar o dia com um plano em andamento não muda os planos que já existem.

## Links

- [ADR-001 (Dominio)](../../../Dominio/docs/adr/001-de-registro-para-planejamento.md), [ADR-003](003-limite-semanal-dinamico.md)
