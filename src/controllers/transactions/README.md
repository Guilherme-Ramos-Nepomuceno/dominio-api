# Módulo de Transações e Lançamentos 💸

O coração financeiro do sistema, gerenciando entradas, saídas e transferências.

### Contexto
Permite o controle total sobre o fluxo de caixa do usuário, suportando transações em cartões de crédito, contas correntes e transferências entre contas.

### Especificações Técnicas
- **Controllers**: `CreateTransactionController`, `TransferController`, `MarkAsPaidController`.
- **Services**: `CreateTransactionUseCase`, `ExecuteTransferUseCase`.
- **Database**: Tabela `Transaction` com relações para `Category` e `Card`.

### Regras de Negócio
1. **Saldo em Tempo Real**: O saldo da conta/cartão deve ser atualizado apenas quando a transação for marcada como `paid` (paga).
2. **Transferências**: Uma transferência consiste em dois lançamentos vinculados (saída de uma conta e entrada em outra).
3. **Estorno**: Transações canceladas não devem impactar o saldo final, mas devem permanecer no histórico para auditoria.
4. **Faturas**: Transações vinculadas a um `cardId` são agrupadas por mês de fatura automaticamente.

### API Endpoints
| Método | Endpoint | Descrição |
| :--- | :--- | :--- |
| `POST` | `/transactions` | Cria um novo lançamento. |
| `POST` | `/transactions/transfer` | Executa uma transferência entre contas. |
| `PATCH` | `/transactions/:id/paid` | Marca uma transação como paga. |
| `GET` | `/transactions` | Lista transações com filtros por data e tipo. |

### Exemplo de Chamada (Transferência)
```bash
curl -X POST http://localhost:3333/transactions/transfer \
  -H "Authorization: Bearer <token>" \
  -d '{
    "fromAccountId": "account_uuid",
    "toAccountId": "account_uuid_2",
    "amount": 150.00,
    "date": "2024-04-23"
  }'
```
---
