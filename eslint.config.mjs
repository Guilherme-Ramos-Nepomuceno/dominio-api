import js from "@eslint/js"
import { defineConfig, globalIgnores } from "eslint/config"
import globals from "globals"
import tseslint from "typescript-eslint"

// ADR-035. ESLint 10 (configuração flat) com typescript-eslint. As regras que
// usam os tipos rodam só no código do app (o que o tsconfig.json compila);
// testes e scripts ficam com as regras sem tipos, que são rápidas.
export default defineConfig([
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      // Prisma (campos Json), respostas da Pluggy e das IAs chegam sem tipo e
      // são validadas com zod ou normalizadas na borda (ADR-022 do front).
      "@typescript-eslint/no-explicit-any": "off",
      // `_algo` marca de propósito o parâmetro exigido pela assinatura
      // (middleware de erro do Express, interface do controller) e o campo
      // descartado num rest.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["src/**/*.spec.ts", "src/test/**"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
      // Consequência do `any` acima: cada acesso a um dado sem tipo vira aviso.
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      // Células de planilha e campos da Pluggy chegam como unknown, e String()
      // é a conversão que se quer (data, número ou texto).
      "@typescript-eslint/no-base-to-string": "off",
      // Método async sem await cumpre a interface (Controller.handle devolve
      // Promise); tirar o async muda o tipo de retorno de cada um.
      "@typescript-eslint/require-await": "off",
      // Ficam ligadas, e são o motivo de usar os tipos: promise solta ou
      // passada onde se espera função comum. O Express 4 não captura promise
      // rejeitada, e uma delas já derrubou a API.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
    },
  },
  globalIgnores(["dist/**", "coverage/**"]),
])
