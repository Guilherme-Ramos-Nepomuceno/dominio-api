# ADR-011: Endurecimento de segurança da API

- **Data**: 2026-10-30
- **Status**: Aceito
- **Decisores**: Guilherme Ramos Nepomuceno
- **Tags**: segurança, dependências

## Contexto e problema

A revisão da `dominio-api` mostrou uma base boa:
- nenhum segredo versionado;
- credenciais da Pluggy com AES-256-GCM;
- senhas com bcrypt;
- `helmet` ligado.

Mas havia lacunas:
- login e cadastro sem rate limit;
- `cors()` aberto a qualquer origem;
- `JWT_SECRET` aceito a partir de 10 caracteres;
- segredos fixos no `docker-compose.yml`;
- upload sem limite de quantidade de arquivos;
- 20 vulnerabilidades no `npm audit`, 3 delas críticas.

## Opções consideradas

- Corrigir cada ponto num commit próprio, sem mudar o comportamento do app
- Trocar a autenticação por cookie httpOnly com CSRF
- Adiar e só rodar o audit

## Decisão

Na branch `chore/seguranca`, um commit por ajuste:

1. **Rate limit** no login e no cadastro: 10 tentativas a cada 15 minutos por **IP + e-mail**, para que uma conta atacada não bloqueie os outros. A resposta é 429. `TRUST_PROXY` informa quantos proxies existem na frente da API (no Render, 1).
2. **CORS** restrito às origens do front, por padrão a da Vercel e o localhost, e configurável em `CORS_ORIGINS`.
3. **`JWT_SECRET` com 32 caracteres ou mais**. Com menos, a API não sobe.
4. **docker-compose** com senha e segredo vindos do `.env`, e um `.env.example` sem valores reais.
5. **Upload**: 1 arquivo e até 10 campos. Arquivo grande demais responde 413, e upload inválido responde 400.
6. **`npm audit fix`**, sem `--force`, com o Prisma alinhado em 6.19.3. As vulnerabilidades caíram de 20 para 5, nenhuma crítica.

A migração para o **zod 4** ficou adiada: ele é usado de verdade nos validators e no `env.ts`. O token continua no header `Authorization`.

### Consequências positivas

- Fecha a força bruta e o uso da API por outros sites, além das vulnerabilidades críticas.
- Uma configuração errada falha na subida da API, e não silenciosamente em produção.

### Consequências negativas

- Trocar o segredo para ter 32 caracteres ou mais desloga todo mundo uma vez.
- Os previews da Vercel ficam bloqueados pelo CORS, a menos que sejam adicionados à lista.
- Restam 5 vulnerabilidades conhecidas (zod, deepmerge-ts e qs), aceitas até a migração.

## Links

- [ADR-012 (Dominio)](../../../Dominio/docs/adr/012-hospedagem-e-ordem-de-publicacao.md)
