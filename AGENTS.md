# Instruções para agentes

## Commits e branches (ADR-037)

Siga o `CONTRIBUTING.md`. Em resumo:

- Assunto `tipo(escopo): efeito para quem usa`, com no máximo 72 caracteres. Corpo obrigatório em `fix`/`perf` e acima de 100 linhas.
- Um assunto por commit e por branch. Um assunto novo que aparece no meio vai para outra branch, a partir da `main`: avise em vez de commitar na branch atual.
- Ajuste em commit ainda não revisado: `git commit --fixup=<sha>`, não um commit novo.
- Antes de dizer que terminou, rode `node scripts/check-commits.mjs` e corrija o que ele acusar.

## ADRs (`docs/adr/`)

Os ADRs dizem como o projeto é hoje, neste repositório e no do front (`Dominio/docs/adr`): leia os da área antes de mexer. Se a mudança altera uma regra escrita num ADR, corrija o ADR no mesmo PR, conforme as regras de `docs/adr/README.md`. Código e ADR em desacordo é defeito: avise.

## Dado pessoal

Este repositório é público. Teste, fixture e comentário usam só dado inventado (CPF `123.456.789-09`, "Maria da Silva", contas fictícias). Nunca cole trecho de extrato, fatura ou log real, nem com o nome trocado: agência, conta, final de cartão, CNPJ e nomes de terceiros também identificam.

## Testes no Windows

O Vitest quebra se o diretório atual vier com a letra do disco minúscula (`c:\...`, comum no Git Bash). Rode a partir de `C:\...` ou pelo PowerShell.
