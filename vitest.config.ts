import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        setupFiles: ['./vitest.setup.ts'],
        // Integração (banco real) roda à parte: npm run test:int.
        exclude: [...configDefaults.exclude, '**/*.int.spec.ts'],
    },
})
