# Módulo de Autenticação 🔐

Este módulo é responsável por todo o fluxo de identidade e segurança do usuário no sistema Dominio.

### Contexto
O Dominio SaaS exige que todas as operações financeiras sejam vinculadas a uma conta segura. Utilizamos JWT (JSON Web Tokens) para persistência de sessão e Bcrypt para hashing de senhas.

### Especificações Técnicas
- **Controller Principal**: `RegisterController`, `LoginController`
- **Service/UseCase**: `RegisterUserUseCase`, `AuthenticateUserUseCase`
- **Hashing**: Bcrypt (salt: 10 rounds)
- **Token**: JWT com validade configurável (Default: 7 dias)

### Regras de Negócio
1. **Unicidade**: Não é permitido registrar dois usuários com o mesmo e-mail.
2. **Complexidade**: A senha deve ser armazenada apenas em formato hash.
3. **Persistência**: O token gerado no login deve ser enviado no header `Authorization: Bearer <token>` para rotas protegidas.

### API Endpoints
| Método | Endpoint | Descrição |
| :--- | :--- | :--- |
| `POST` | `/auth/register` | Cria um novo usuário. |
| `POST` | `/auth/login` | Autentica e retorna o token JWT. |

### Exemplo de Uso
```typescript
// Exemplo de payload para Registro
{
  "name": "Guilherme Ramos",
  "email": "guilherme@exemplo.com",
  "password": "senha_segura_aqui"
}
```
---
> Notas: O middleware `AuthMiddleware` valida o token em todas as rotas subjacentes.
