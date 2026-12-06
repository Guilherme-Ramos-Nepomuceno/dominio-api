# ADR-023: Backend como única fonte dos dados padrão da conta

- **Data**: 2026-11-05
- **Revisado**: 2026-12-06
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: arquitetura, dados

## Contexto e problema

Uma conta apareceu com dois cartões "Dinheiro". O backend cria esse cartão no cadastro (`auth.service.ts`, `family.service.ts`), e o front também criava (`seedDefaultCashCard` em `lib/storage.ts`) quando a lista de cartões voltava vazia. O front guardava uma promise de módulo para evitar duplicar, mas ela era limpa no `.finally`: uma resposta vazia que chegasse atrasada disparava a criação de novo. As categorias padrão seguem o mesmo padrão no front.

## Opções consideradas

- Só o backend cria os dados padrão; o front apenas lê
- Manter os dois e corrigir a trava do front
- Restrição única no banco (ex.: um cartão "Dinheiro" por usuário)

## Decisão

- Os dados padrão da conta (cartão "Dinheiro", categorias e os 4 grupos do plano) são criados **só no backend**, no cadastro e ao criar a conta do casal.
- As categorias padrão saem de um lugar só: `CategoryGroupService.createDefaultCategories`, com a lista em `src/utils/default-categories.ts`.
- O front não cria nada quando recebe uma lista vazia: `getCards` e `getCategories` só mapeiam o que a API devolve.
- Conta que ficou sem categoria antes desta regra recebe as padrão pelo script `npm run backfill:default-categories`.

## Confirmação

`category-group.service.spec.ts`, `auth.service.spec.ts` e `family.service.spec.ts` conferem que o cadastro e a conta do casal criam as categorias padrão pelo mesmo caminho.

### Consequências positivas

- Acaba a corrida entre cliente e servidor, e uma regra fica num lugar só.
- Outros clientes recebem os mesmos dados padrão.

### Consequências negativas

- Contas antigas criadas antes da criação no backend, se existirem, ficam sem "Dinheiro".
- As duplicatas que já existem no banco **não foram limpas**. Isso exige um script de correção com acesso a produção.

## Links

- [ADR-024](024-migrations-somente-aditivas.md)
