# ADR-023: Backend como única fonte dos dados padrão da conta

- **Data**: 2026-11-05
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

- Os dados padrão da conta são criados **só no backend**, no cadastro ou ao entrar na família.
- O front não cria nada quando recebe uma lista vazia: `getCards` só mapeia o que a API devolve.
- Para o cartão "Dinheiro", a mudança já está feita. Para as categorias padrão, a mesma correção fica **pendente**.

### Consequências positivas

- Acaba a corrida entre cliente e servidor, e uma regra fica num lugar só.
- Outros clientes recebem os mesmos dados padrão.

### Consequências negativas

- Contas antigas criadas antes da criação no backend, se existirem, ficam sem "Dinheiro".
- As duplicatas que já existem no banco **não foram limpas**. Isso exige um script de correção com acesso a produção.
- As categorias continuam com o risco até a correção pendente.

## Links

- [ADR-024](024-migrations-somente-aditivas.md)
