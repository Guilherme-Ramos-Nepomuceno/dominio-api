# Segurança

O Domínio guarda dados financeiros de pessoas reais. Se você achou uma falha, obrigado por avisar, e por avisar em particular.

## Como relatar

Use o relato privado do GitHub: aba **Security**, botão **Report a vulnerability** ([link direto](https://github.com/Guilherme-Ramos-Nepomuceno/dominio-api/security/advisories/new)). Só o mantenedor vê o relato.

**Não abra issue pública**, nem PR com a correção antes de combinar: os dois expõem a falha antes de a versão hospedada ser corrigida.

Ajuda no relato:

- o que dá para fazer e com qual acesso (sem conta, com conta comum, membro da conta do casal, cliente MCP);
- os passos ou a requisição que mostram a falha;
- a versão: o commit, ou "versão hospedada".

A falha corrigida entra num commit normal, e o aviso de segurança no GitHub é publicado depois que a versão hospedada estiver atualizada. Se quiser, seu nome entra nos créditos do aviso.

## O que interessa

- ver ou alterar dados de outra pessoa ou de outra conta do casal;
- entrar sem senha, manter a sessão depois do logout ou da troca de senha, virar admin;
- vazar a credencial da Pluggy, a chave de IA ou um token MCP;
- fazer a API chamar um endereço interno ou arbitrário;
- dado pessoal em log, em mensagem de erro ou no histórico do repositório.

## O que fica de fora

- negação de serviço por volume de requisições;
- cabeçalho ausente sem um ataque que dependa dele;
- falhas em serviços de terceiros (Pluggy, Render, Vercel, Neon): relate a eles.

## Como testar

Teste na sua própria instância ([Rodar localmente](README.md#rodar-localmente)) ou, na versão hospedada, só com contas suas ou com o modo demo. Não acesse dados de outras pessoas, mesmo que a falha permita: pare no primeiro sinal e relate.

## Versões

Só a `main`, que é o que roda na versão hospedada, recebe correção.
