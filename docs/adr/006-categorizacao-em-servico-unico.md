# ADR-006: Categorização num serviço único, com 5 fontes em ordem e nível de confiança

- **Data**: 2026-10-30
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: categorização, arquitetura, banco

## Contexto e problema

A sugestão de categoria só acertava com descrição idêntica a uma importação anterior ou com o mesmo prefixo antes do `*`. A lógica estava duplicada entre `transaction-import.service.ts` e `pluggy.service.ts`. A categoria que a Pluggy já devolvia era ignorada. O objetivo é que a pessoa quase nunca escolha uma categoria do zero.

## Opções consideradas

- Serviço único com fontes determinísticas em ordem de prioridade
- Classificador com IA desde o início
- Manter a lógica duplicada e só acrescentar regras

## Decisão

- Um **`CategorizationService`** usado pelo registro manual, pela importação e pela Pluggy.
- A primeira fonte que responder ganha:

| # | Fonte | Confiança | Efeito |
|---|-------|-----------|--------|
| 1 | Regra da pessoa (`CategoryRule`, com faixa de valor opcional) | Alta | Aplica direto, com selo "automático" e opção de desfazer |
| 2 | Histórico exato | Alta | Aplica direto |
| 3 | Comerciante normalizado (`merchantKey`) | Média | Vai para a caixa com a sugestão selecionada |
| 4 | Categoria da Pluggy mapeada (`PluggyCategoryMap`) | Média | Vai para a caixa com a sugestão selecionada |
| 5 | Dicionário de comerciantes conhecidos | Baixa | Aparece como chip, sem seleção |

- **`merchantKey`**: a descrição sem prefixo de maquininha, códigos, cidade e parcela, com variações unificadas (`IFD`, `IFOOD`). Fica salva no lançamento, e um script preencheu os lançamentos antigos.
- **`categorizedBy`** registra a origem de cada categorização.
- **Regras aprendidas**: classificar o mesmo comerciante igual 2 vezes faz o app perguntar se deve sempre classificar assim. Com dois ou mais comerciantes, a pergunta vem agrupada ("criar regras para 3 comerciantes?") e tem um "ver detalhes" para marcar ou desmarcar cada um. A tela de Regras também sugere regras a partir do histórico ([ADR-020](020-regras-sugeridas-pelo-historico.md)).
- IA para comerciantes sem histórico ficou para uma fase posterior, por custo e privacidade.

### Consequências positivas

- Uma lógica só, testada, e o mesmo resultado em todas as entradas.
- É previsível e explicável: dá para mostrar de onde veio cada sugestão.

### Consequências negativas

- Uma regra aprendida errada classifica muita coisa errada. O selo, o desfazer e a pergunta ao corrigir reduzem esse risco.
- A normalização é feita por heurística e precisa de ajustes, como o caso em que o comerciante virava a cidade.
- O dicionário é mantido à mão.

## Links

- [ADR-005](005-categoria-opcional-e-caixa-a-classificar.md), [ADR-020](020-regras-sugeridas-pelo-historico.md)
