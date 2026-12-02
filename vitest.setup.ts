import 'reflect-metadata'

process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/dominio?schema=public'
process.env.JWT_SECRET = 'super-secret-key-for-testing-only-0123456789'
process.env.JWT_EXPIRES_IN = '7d'
process.env.PORT = '3333'
// 32 bytes em base64 — só precisa decodificar certo, não precisa bater com
// nenhuma chave real (nenhum teste criptografa/descriptografa credencial de
// verdade contra um banco de verdade).
process.env.PLUGGY_CREDENTIALS_ENCRYPTION_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
process.env.AI_KEYS_ENCRYPTION_KEY = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBA='
