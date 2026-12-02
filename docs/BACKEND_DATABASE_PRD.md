> **Status: substituído.** Este PRD inicial previa um app offline-first, com fila de mutações no navegador e LocalStorage. Isso não foi adotado: o backend é a única fonte dos dados ([ADR-023](adr/023-backend-como-fonte-dos-dados-padrao.md)). As decisões atuais estão em [docs/adr](adr/README.md). Mantido só como registro histórico.

# PRD - Backend Dominio (SaaS & Sync Engine)

## 1. Visão Geral

Este documento define os requisitos técnicos para a implementação do back-end do sistema **Dominio**, transicionando de uma arquitetura puramente local para um modelo **SaaS (Software as a Service)** com sincronização na nuvem.

## 2. Abordagem Offline-First

A aplicação continuará priorizando a persistência local (LocalStorage) para garantir performance instantânea e funcionamento sem internet. O back-end servirá como o "Source of Truth" persistente e facilitador de multi-dispositivo.

### Fluxo de Sincronização

1. **Queue de Mutações**: Cada ação no front-end (add, update, delete) gera um evento em uma fila local.
2. **Sync Trigger**: O sistema tenta sincronizar assim que houver conexão.
3. **Conflict Resolution**: Utilização do campo `updatedAt` para estratégia *Last-Write-Wins* (ou versionamento vetorial se necessário).

## 3. Requisitos Funcionais (API)

### Módulo de Autenticação (Auth)

- Cadastro e login via JWT.
- Suporte a multi-inquilinato (cada `User` possui seu próprio ecossistema de dados).

### Gestão de Dados

- **Endpoints CRUD**: Para `Transactions`, `Cards`, `Categories`, `Goals` e `Savings`.
- **Bulk Sync**: Endpoint otimizado para enviar múltiplos dados locais em uma única requisição.

### Regras de Negócio (Server-Side)

- Validação de saldo ao marcar transações como pagas.
- Processamento de projeção de faturas (mesma lógica do front, mas validada no back).

## 4. Requisitos Não Funcionais

- **Stack**: Node.js (Next.js API ou Express).
- **Segurança**: HTTPS, Sanatização de inputs e Rate Limiting.
- **Performance**: Tempo de resposta de API < 200ms para endpoints de sync.

---

# PRD - Implementação de Banco de Dados (PostgreSQL + Prisma)

## 1. Estratégia de Modelagem

O banco de dados será implementado utilizando **PostgreSQL** devido ao suporte robusto a transações e integridade relacional, essencial para dados financeiros.

## 2. Design do Schema (Prisma)

A estruturação foi feita pensando em **SaaS**, onde cada tabela é indexada pelo `userId`.

### Arquitetura de Tabelas

- **Users & Settings**: Dados de perfil e configurações globais (moeda, meta de gastos).
- **Cards & Savings**: Contas bancárias e reservas financeiras vinculadas.
- **Taxonomia (Categories)**: Categorias customizáveis por usuário.
- **Transactions (Core)**: A tabela mais densa, suportando recorrência e parcelamento via auto-relacionamento (`parentId`).

## 3. Otimizações e Performance

### Índices (Indexes)

- `[userId, date]`: Essencial para buscas de histórico e dashboards mensais.
- `[userId, type]`: Otimização para filtros de Despesa/Receita.
- `[parentId]`: Performance em buscas de grupos de parcelas/recorrências.
- `[status]`: Filtragem rápida de contas pendentes.

### Relacionamentos

- **Cascade Delete**: Ao deletar um usuário, todos os seus dados vinculados são removidos automaticamente (GDPR compliance).
- **Modularidade**: Tabelas separadas para Metas e Reservas, mantendo a responsabilidade única.

## 4. Tipos de Dados

- **Decimal(10, 2)**: Utilizado em todos os campos de valores monetários para evitar imprecisões de ponto flutuante (binário/IEEE 754).
- **Enums**: Rigidez nos estados de transação e tipos de cartão para evitar dados inconsistentes.
