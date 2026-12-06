# Como contribuir: commits, branches e PRs

Regras do [ADR-037](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio/blob/main/docs/adr/037-fluxo-de-commits-e-prs.md), que fica no repositório do front e vale para os dois. O motivo de cada uma está lá; aqui fica o como, para quem faz o commit, pessoa ou agente.

Mudança grande ou que muda comportamento: abra uma issue antes, para combinar o caminho. Falha de segurança não vai em issue: veja o [SECURITY.md](SECURITY.md).

Uma vez por clone, ligue o hook que confere a mensagem ao gravar:

```sh
git config core.hooksPath .githooks
git config rebase.autoSquash true
```

## Branch

- **Um assunto por branch**, com o nome `tipo/assunto`: `feat/assistente-ia`, `fix/limite-semanal`, `chore/ci-audit`. As fatias de um mesmo PRD contam como um assunto.
- **Mudança que também mexe no front** usa uma branch de mesmo nome no [Dominio](https://github.com/Guilherme-Ramos-Nepomuceno/Dominio). O E2E do CI do front procura a branch da API com esse nome; se ela não existir, usa a `main` da API.
- Apareceu outro assunto no meio do caminho (ferramenta, CI, correção alheia)? Ele vai para outra branch, a partir da `main`.
- **Branch que só fica verde com outra** (a correção de dependência sem a qual o CI não passa, por exemplo): faça `git merge` da branch de suporte na principal e abra **um PR só** para a `main`, dizendo no corpo o que veio junto. Não abra PR com base em outra branch.

## Commit

### Assunto

```
tipo(escopo): efeito para quem usa, no presente
```

- **Tipos**: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `ci`, `build`, `revert`, `style`.
- **O escopo é obrigatório**, em minúsculas e com hífen: a área (`plano`, `cartoes`, `pluggy`, `assistente`, `mcp`, `auth`, `ci`, `adr`).
- **No máximo 72 caracteres e sem ponto final.** O PRD e o ADR vão no corpo quando não cabem.
- O assunto descreve **o que muda para quem usa o app**, não o código: "fatura não some ao trocar o fechamento", e não "corrige query do invoice".

### Corpo

Obrigatório em:

- `fix` e `perf`: diga **a causa**, não só o sintoma;
- qualquer commit com mais de **100 linhas** alteradas (sem contar o lockfile).

O diff já mostra o quê. O corpo diz **por quê**, o que ficou de fora e como foi conferido. Exemplo:

```
fix(auth): falha do banco no login vira 500, sem derrubar a API

O Express 4 não captura promise rejeitada em middleware. Quando o pool do
banco estourava dentro do auth, a rejeição escapava e matava o processo.
O adaptador agora repassa o erro para o next(error).
```

### Tamanho e assunto único

- **Referência: até cerca de 400 linhas alteradas por commit.** Acima disso o CI avisa, sem bloquear. Remoção de código morto, renomeação em massa e arquivo gerado passam; diga no corpo por que não deu para dividir.
- **Um assunto por commit.** Sinais de que são dois: a mensagem precisa de uma lista com temas diferentes, ou há um "corrige..." dentro de um `feat`. A correção vira um `fix` à parte.
- Para dividir o que já está alterado: `git add -p`.

### Teste

- Código novo ou alterado em `src/` vem **com o teste no mesmo commit** (`src/**/test/*.spec.ts`; integração com banco em `*.int.spec.ts`).
- Se o teste ficou no front (E2E, por exemplo), o corpo diz onde: `Teste: Dominio, e2e/<arquivo>.spec.ts`.

### Banco e configuração

- **Migration só aditiva** ([ADR-024](docs/adr/024-migrations-somente-aditivas.md)): coluna nova é opcional ou tem default, e nada é apagado ou renomeado no mesmo deploy. O CI aplica todas as migrations num banco vazio e confere se o `schema.prisma` bate com elas.
- **Variável de ambiente nova** entra em `src/config/env.ts`, no `.env.example` e na tabela do README, no mesmo commit.

## Ajustes antes da revisão: fixup

Ajuste de algo que ainda não foi revisado não vira um commit novo de "fix: ...". Ele entra no commit que ajusta:

```sh
git commit --fixup=<sha do commit original>
# antes de abrir o PR, ou de pedir revisão de novo:
git rebase -i --autosquash origin/main
```

O CI recusa `fixup!` esquecido. **Depois que o PR foi revisado ou entrou na main, não se reescreve mais**: a correção vira um commit novo.

## PR e main

- **Tudo entra na `main` por PR com o CI verde**, numa `main` protegida no GitHub, inclusive para quem é dono do repositório.
- **Entra por merge commit, não por squash.** Os commits por assunto ficam inteiros para `git bisect` e `git revert`, e `git log --first-parent main` lê como a lista de PRs.
- O template do PR traz a lista do que conferir antes.

## Licença das contribuições

O código é distribuído sob a [PolyForm Noncommercial 1.0.0](LICENSE), e o autor também oferece o Domínio como serviço pago. Ao abrir um PR, você declara que a contribuição é sua e concorda que ela seja distribuída sob a mesma licença e usada pelo autor do projeto também na versão hospedada.

## Checar à mão

```sh
npx tsc --noEmit -p .                     # tipos
npm test                                  # unidade
node scripts/check-commits.mjs            # commits de origin/main..HEAD
node scripts/check-commits.mjs main       # contra outra base
```

Integração, com Docker: `npm run test:db:up`, `npm run test:db:migrate`, `npm run test:int` e, no fim, `npm run test:db:down`.

O CI roda a mesma checagem nos commits do PR gravados a partir de 06/12/2026. Commits anteriores, já publicados, não são reescritos.
