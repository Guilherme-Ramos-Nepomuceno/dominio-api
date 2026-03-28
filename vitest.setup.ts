import 'reflect-metadata'

process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/dominio?schema=public'
process.env.JWT_SECRET = 'super-secret-key-for-testing'
process.env.JWT_EXPIRES_IN = '7d'
process.env.PORT = '3333'
