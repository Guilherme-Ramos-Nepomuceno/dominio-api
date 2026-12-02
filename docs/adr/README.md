# Architecture Decision Records

A numeração é única entre o front (Dominio) e a API (dominio-api), em ordem cronológica. Cada ADR fica no repositório em que a decisão tem mais impacto.

ADRs não são editados: uma decisão nova substitui a antiga num ADR novo, com o status "Substituído por ADR-NNN".

**001–012**: mudança de conceito para planejamento, segurança e deploy (30/10 a 02/11/2026).  
**013–024**: redesenho das telas, casal e regras sugeridas (05/11/2026).

| ADR | Decisão | Repositório |
|-----|---------|-------------|
| [001](../../../Dominio/docs/adr/001-de-registro-para-planejamento.md) | De registro para planejamento: a torre do mês | Dominio |
| [002](002-desejos-do-mes.md) | Desejos do mês | dominio-api |
| [003](003-limite-semanal-dinamico.md) | Limite semanal dinâmico | dominio-api |
| [004](004-inicio-do-mes-configuravel.md) | Início do mês configurável | dominio-api |
| [005](005-categoria-opcional-e-caixa-a-classificar.md) | Categoria opcional e caixa A classificar | dominio-api |
| [006](006-categorizacao-em-servico-unico.md) | Categorização em serviço único (5 fontes) | dominio-api |
| [007](007-sincronizacao-automatica-da-pluggy.md) | Sincronização automática da Pluggy | dominio-api |
| [008](008-rituais-pwa-e-web-push.md) | Rituais, PWA e web push | dominio-api |
| [009](009-eventos-de-produto-e-admin.md) | Eventos de produto e tela de admin | dominio-api |
| [010](../../../Dominio/docs/adr/010-vitorias-e-sequencia-no-azul.md) | Vitórias e sequência no azul | Dominio |
| [011](011-endurecimento-de-seguranca-da-api.md) | Endurecimento de segurança da API | dominio-api |
| [012](../../../Dominio/docs/adr/012-hospedagem-e-ordem-de-publicacao.md) | Hospedagem e ordem de publicação | Dominio |
| [013](../../../Dominio/docs/adr/013-pagina-corrida-sem-cartoes.md) | Página corrida sem cartões, cor só com significado | Dominio |
| [014](../../../Dominio/docs/adr/014-navegacao-flutuante-e-voltar.md) | Menu inferior flutuante e Voltar com trilha | Dominio |
| [015](../../../Dominio/docs/adr/015-hierarquia-da-home.md) | Home de hoje para o mês | Dominio |
| [016](../../../Dominio/docs/adr/016-componentes-de-formulario-unicos.md) | FormSheet e AppSelect como componentes únicos | Dominio |
| [017](../../../Dominio/docs/adr/017-bussola-no-lugar-de-estatisticas.md) | Bússola no lugar de Estatísticas | Dominio |
| [018](018-sobra-da-semana-configuravel.md) | Sobra ou excesso da semana configurável | dominio-api |
| [019](019-divisao-das-contas-do-casal.md) | Divisão das contas fixas do casal | dominio-api |
| [020](020-regras-sugeridas-pelo-historico.md) | Regras de categoria sugeridas pelo histórico | dominio-api |
| [021](021-despesa-por-meio-de-pagamento.md) | Gasto do mês soma débito e crédito | dominio-api |
| [022](../../../Dominio/docs/adr/022-logica-pura-testavel-e-mvvm.md) | Lógica pura testável e MVVM | Dominio |
| [023](023-backend-como-fonte-dos-dados-padrao.md) | Backend como única fonte dos dados padrão | dominio-api |
| [024](024-migrations-somente-aditivas.md) | Migrations somente aditivas | dominio-api |
| [025](025-conexao-pluggy-pelo-widget-e-webhook.md) | Conexão da Pluggy pelo widget e aviso por webhook | dominio-api |
| [026](026-job-de-notificacoes-na-api-e-api-acordada.md) | Job de notificações dentro da API, e API mantida acordada | dominio-api |
| [027](027-fatura-aberta-e-pendencias-pagas-pelo-banco.md) | Fatura aberta como "a pagar" e pendências pagas pelo banco | dominio-api |
| [028](028-saude-da-conexao-e-investimentos-da-pluggy.md) | Saúde da conexão, investimentos e webhook completo da Pluggy | dominio-api |
| [029](029-parcelas-previstas-e-mesma-compra-a-mao.md) | Parcelas previstas na fatura aberta e "é a mesma compra?" no cartão ligado ao banco | dominio-api |
| [030](../../../Dominio/docs/adr/030-identidade-da-marca.md) | Identidade da marca: "Seu mês no azul.", Torre em D e azul ultramar | Dominio |
| [031](../../../Dominio/docs/adr/031-reservas-alocadas-em-objetivos.md) | Reservas separadas para objetivos, tipo da reserva e investimentos por tipo | Dominio + dominio-api |
| [032](../../../Dominio/docs/adr/032-reserva-por-grupo-sem-cartao.md) | Reserva por grupo (Segurança, Planejado, Futuro), sem cartão obrigatório | Dominio + dominio-api |
| [033](../../../Dominio/docs/adr/033-composicao-do-saldo-das-reservas.md) | Composição do saldo das reservas, reserva Guardado e ajuste automático | Dominio + dominio-api |
| [036](../../../Dominio/docs/adr/036-assistente-com-ia-e-conexao-por-mcp.md) | Assistente com IA (chave da própria pessoa) e conexão por MCP | Dominio + dominio-api |
