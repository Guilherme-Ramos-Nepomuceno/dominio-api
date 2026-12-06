<!-- Regras: CONTRIBUTING.md (ADR-037). Apague o que não se aplica. -->

## O que muda para quem usa

<!-- Uma ou duas frases. Se precisar de "e também", talvez sejam dois PRs. -->

## Como conferir

- [ ] `npx tsc --noEmit -p .` e `npm test`
- [ ] `npm run test:int`, se mexeu em repositório, migration ou consulta
- [ ] E2E do front, se mexeu em fluxo coberto

## Antes de pedir revisão

- [ ] A branch trata de **um** assunto (fatias do mesmo PRD contam como um)
- [ ] Ajustes viraram `--fixup` e foram absorvidos (`git rebase -i --autosquash origin/main`)
- [ ] Código novo em `src/` tem teste no mesmo commit, ou o corpo diz onde ele está
- [ ] Migration só aditiva (ADR-024)
- [ ] Variável de ambiente nova está em `src/config/env.ts`, no `.env.example` e no README
- [ ] Mudança no front: branch de mesmo nome no `Dominio`, com PR próprio: <!-- link -->
- [ ] Decisão nova de arquitetura ou produto: ADR <!-- número -->
- [ ] Mudou uma regra que está num ADR (dos dois repositórios)? O ADR foi corrigido neste PR
