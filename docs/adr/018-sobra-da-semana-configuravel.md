# ADR-018: Sobra ou excesso da semana configurável (MONTH ou WEEK)

- **Data**: 2026-11-05
- **Status**: Aceito (complementa o [ADR-003](003-limite-semanal-dinamico.md))
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: regra-de-negócio, banco

## Contexto e problema

O limite da semana era sempre recalculado com o que restava do mês. Quem estourava na terça via as semanas seguintes encolherem, e quem economizava via as próximas crescerem. Para algumas pessoas isso é o certo, porque o mês é o que importa. Para outras, o estouro deve ficar na semana em que aconteceu: se estourou na terça, o ideal é não gastar no resto da semana, sem empurrar o problema para frente.

## Opções consideradas

- Preferência por pessoa: `MONTH` (padrão) ou `WEEK`
- Sempre recalcular pelo mês (o comportamento anterior)
- Sempre manter o limite fixo por semana

## Decisão

- Nova coluna `Setting.weekCarryOver` (`TEXT`, padrão `'MONTH'`), na migration `20261105120000_week_carry_over`.
- O cálculo fica em `computeWeekLimit` (`src/utils/week-calculator.ts`):
  - `MONTH`: (variável planejado − gasto antes da semana) ÷ dias restantes do período × dias da semana.
  - `WEEK`: variável planejado ÷ dias do período × dias da semana.
- O backend é a fonte do número. O front só mostra o resultado e a opção em Configurações.

### Consequências positivas

- Atende os dois perfis sem mudar o padrão de quem já usava o app.
- A regra fica num lugar só, testada no backend.

### Consequências negativas

- Em `WEEK`, a soma das semanas pode passar do planejado no mês sem que o limite semanal avise.
- O valor é `TEXT`, não enum do Postgres. A validação depende do validator da API.

## Links

- [ADR-003](003-limite-semanal-dinamico.md), [ADR-015 (Dominio)](../../../Dominio/docs/adr/015-hierarquia-da-home.md), [ADR-024](024-migrations-somente-aditivas.md)
