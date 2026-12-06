# ADR-011: Endurecimento de segurança da API

- **Data**: 2026-10-30
- **Revisado**: 2026-12-06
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

As regras:

1. **Rate limit** no login e no cadastro: 10 tentativas a cada 15 minutos por **IP + e-mail**, para que uma conta atacada não bloqueie os outros. A resposta é 429. `TRUST_PROXY` informa quantos proxies existem na frente da API (no Render, 1).
2. **CORS** restrito às origens do front, por padrão a da Vercel e o localhost, e configurável em `CORS_ORIGINS`.
3. **`JWT_SECRET` com 32 caracteres ou mais**. Com menos, a API não sobe.
4. **docker-compose** com senha e segredo vindos do `.env`, e um `.env.example` sem valores reais.
5. **Upload**: 1 arquivo e até 10 campos. Arquivo grande demais responde 413, e upload inválido responde 400.
6. **Dependências**: o CI da API barra vulnerabilidade alta ou crítica nas dependências de produção (`npm audit --audit-level=high --omit=dev`). A correção é com `npm audit fix`, sem `--force`.
7. **Override só quando o pacote de cima trava a versão.** Nesse caso, a dependência vai para `overrides` no `package.json`, na menor faixa que corrige (`~` quando o pacote de cima pede versão exata). Cada override fica na tabela abaixo, com o motivo e a condição para sair. Quem atualiza o pacote de cima confere a tabela e tira o override que deixou de ser preciso.

| Override | Motivo | Sai quando |
|---|---|---|
| `effect ~3.22.6` | GHSA-7589-6fvf-x4pw. O `@prisma/config` 6.19 pede `3.21.0` exato, e o do Prisma 7 pede `3.20.0` | o `@prisma/config` pedir `effect` 3.22.1 ou maior |
| `deepmerge-ts ^8.0.2` | GHSA-ggr8-5vv4-36mx. O `@prisma/config` 6.19 pede `7.1.5` exato | o projeto subir para o Prisma 7, que já pede a 8.0.2 |
| `qs ^6.17.1` | DoS no `qs` até 6.16.0. O `express` 4 pede `~6.14.0` e o `body-parser` pede `~6.16.0` | os dois aceitarem `qs` 6.17.1 ou maior |

8. **Senha de novo para o que toma a conta.** Trocar o e-mail e excluir a conta pedem a senha atual, mesmo com a sessão aberta: o e-mail é o login e decide quem é admin (ADR-009). Senha errada responde 403, porque o front trata 401 como sessão vencida. Erros de senha nessas rotas têm o mesmo limite do login, 10 a cada 15 minutos, contados por pessoa.

O token continua no header `Authorization`.

### Consequências positivas

- Fecha a força bruta e o uso da API por outros sites, além das vulnerabilidades críticas.
- Uma configuração errada falha na subida da API, e não silenciosamente em produção.

### Consequências negativas

- Trocar o segredo para ter 32 caracteres ou mais desloga todo mundo uma vez.
- Os previews da Vercel ficam bloqueados pelo CORS, a menos que sejam adicionados à lista.
- Uma vulnerabilidade nova numa dependência trava o CI até ser corrigida, mesmo que não tenha relação com a mudança do PR.

## Links

- [ADR-012 (Dominio)](../../../Dominio/docs/adr/012-hospedagem-e-ordem-de-publicacao.md)
