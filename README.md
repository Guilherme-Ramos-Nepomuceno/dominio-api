# Dominio API - Personal Finance Manager 🚀

Backend API para o ecossistema Dominio SaaS, um sistema avançado de gerenciamento de finanças pessoais focado em performance, segurança e suporte offline-first.

![Project Status](https://img.shields.io/badge/Status-Development-yellow)
![License](https://img.shields.io/badge/License-MIT-green)
![Version](https://img.shields.io/badge/Version-1.0.0-blue)

---

## 🛠 Quick Start

Para rodar o projeto localmente em menos de 2 minutos, siga os passos:

```bash
# 1. Clone o repositório
git clone <repo-url>
cd dominio-api

# 2. Instale as dependências
npm install

# 3. Suba o banco de dados (PostgreSQL) via Docker
docker compose up -d db

# 4. Sincronize o banco e gere o Prisma Client
npx prisma db push

# 5. Inicie o servidor em modo desenvolvimento
npm run dev
```

O servidor estará disponível em `http://localhost:3333`.

---

## 🏗 Arquitetura

O projeto utiliza **Clean Architecture** (Arquitetura Limpa) para garantir desacoplamento e facilidade de testes.

### Fluxo de Dados
```mermaid
graph TD
    Client(Cliente/Frontend) --> Routes(Express Routes)
    Routes --> Adapter(Route Adapter)
    Adapter --> Controller(Controllers)
    Controller --> UseCase(Services/UseCases)
    UseCase --> Repository(Repositories)
    Repository --> DB[(PostgreSQL / Prisma)]
```

### Estrutura de Pastas
```text
src/
├── adapters/       # Adaptadores para Express (Request/Response)
├── config/         # Configurações globais e env vars
├── containers/     # Injeção de Dependência (TSyringe)
├── controllers/    # Orquestradores de entrada e saída
├── repositories/   # Interface e implementação de acesso a dados
├── services/       # Lógica de Negócio (Use Cases)
├── presentation/   # Protocolos de apresentação
└── routes/         # Definições de rotas do Express
```

---

## 🔐 Variáveis de Ambiente

Crie um arquivo `.env` na raiz baseado no exemplo abaixo:

| Key | Description | Required | Default |
| :--- | :--- | :---: | :--- |
| `DATABASE_URL` | String de conexão PostgreSQL | **Y** | - |
| `JWT_SECRET` | Chave secreta para assinatura de tokens | **Y** | - |
| `PORT` | Porta onde a API será executada | N | `3333` |
| `JWT_EXPIRES_IN` | Tempo de expiração do token | N | `7d` |

---

## 📖 Índice de Funcionalidades

Acesse a documentação detalhada de cada módulo:

- [**Autenticação**](src/controllers/auth/README.md): Registro, Login e Segurança.
- [**Transações**](src/controllers/transactions/README.md): Gestão de lançamentos e transferências.
- [**Sincronização (Sync)**](src/controllers/sync/README.md): Sistema Bulk Sync para suporte offline.
- **Cartões & Categorias**: Gestão de ativos e organização.

---

## 🧪 Testes

O projeto utiliza **Vitest** para testes unitários e de integração.

```bash
npm run test          # Roda todos os testes
npm run test:coverage # Gera relatório de cobertura
```

---
> Desenvolvido com foco em alta fidelidade técnica e escalabilidade.
