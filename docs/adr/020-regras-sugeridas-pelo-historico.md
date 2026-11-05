# ADR-020: Regras de categoria sugeridas pelo histórico, só com confirmação

- **Data**: 2026-11-05
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: categorização, banco

## Contexto e problema

As regras de categoria ("sempre colocar X em Y") eram criadas à mão, ou surgiam da pergunta feita ao categorizar. Muita gente já tinha classificado o mesmo comerciante várias vezes, sempre na mesma categoria, sem nunca criar a regra. Criar a regra sozinho arriscaria classificar errado sem a pessoa saber.

## Opções consideradas

- Sugerir a partir do histórico e só criar a regra com confirmação
- Criar a regra automaticamente depois de N classificações iguais
- Não sugerir nada e depender da criação manual

## Decisão

- `buildRuleSuggestions` (`src/utils/rule-suggestions.ts`, com testes) olha as classificações manuais. Um comerciante vira candidato quando:
  - foi classificado igual pelo menos 2 vezes (`SUGGESTION_MIN_COUNT`);
  - as classificações recentes concordam, dentro das últimas 5 (`SUGGESTION_RECENT_WINDOW`).
- No máximo 15 sugestões por vez (`SUGGESTION_LIMIT`).
- A sugestão aparece na tela de Regras e só vira regra quando a pessoa confirma.
- Sugestões dispensadas ficam em `Setting.dismissedRuleKeys` (JSON com a lista de `merchantKey`), na migration `20261105150000_dismissed_rule_keys`, e não voltam a aparecer.

### Consequências positivas

- Aproveita o trabalho que a pessoa já fez, sem tirar dela o controle.
- O cálculo é puro e testável, sem tabela nova.

### Consequências negativas

- A lista de dispensadas cresce sem limite dentro de um JSON e não tem índice.
- Dispensar é para sempre. Não há tela para desfazer.

## Links

- [ADR-024](024-migrations-somente-aditivas.md)
