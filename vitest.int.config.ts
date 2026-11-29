import { defineConfig } from 'vitest/config'

// Testes de integração: rodam contra o banco de teste de verdade
// (docker-compose.test.yml, porta 5434). Precisam do banco no ar e com as
// migrations aplicadas: npm run test:db:up && npm run test:db:migrate.
// O DATABASE_URL vem do .env.test (script test:int).
export default defineConfig({
    test: {
        include: ['src/**/*.int.spec.ts'],
        setupFiles: ['reflect-metadata'],
        // Um arquivo por vez: os testes contam linhas do banco inteiro.
        fileParallelism: false,
        testTimeout: 30_000,
    },
})
