# Módulo de Sincronização (Bulk Sync) 🔄

Sistema robusto para garantir a consistência de dados em aplicações que suportam modo offline.

### Contexto
O frontend (Dominio Web/Mobile) pode operar offline. As alterações são enfileiradas no `localStorage` e enviadas em lote (bulk) assim que a conexão é restaurada. Este módulo processa esses lotes.

### Especificações Técnicas
- **Controller**: `BulkSyncController`
- **Usecase**: `ProcessBulkSyncUseCase`
- **Protocolo**: Envio de array de operações com `action`, `timestamp` e `data`.

### Regras de Negócio
1. **Resolução de Conflitos**: O sistema utiliza a estratégia "Last Write Wins" baseada no timestamp da operação, a menos que haja uma regra específica de integridade.
2. **Atomicidade**: O processamento do lote deve ser preferencialmente atômico (tudo ou nada) para evitar estados parciais.
3. **Ordem de Execução**: As operações devem ser processadas na mesma ordem cronológica em que ocorreram no cliente.

### API Endpoint
| Método | Endpoint | Descrição |
| :--- | :--- | :--- |
| `POST` | `/sync/bulk` | Recebe um lote de operações para sincronização. |

### Estrutura do Payload
```json
{
  "operations": [
    {
      "type": "TRANSACTION_CREATE",
      "data": { ... },
      "timestamp": "2024-04-23T10:00:00Z"
    },
    {
      "type": "CATEGORY_UPDATE",
      "data": { ... },
      "timestamp": "2024-04-23T10:05:00Z"
    }
  ]
}
```
---
