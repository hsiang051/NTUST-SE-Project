import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

/**
 * Pure Node Vitest config for fast unit tests and StrykerJS mutation testing.
 * Keeps pure domain/policy/shared tests completely decoupled from Nuxt SSR boot overhead.
 */
export default defineConfig({
  resolve: {
    alias: {
      '#shared': fileURLToPath(new URL('./shared', import.meta.url)),
      '~': fileURLToPath(new URL('./app', import.meta.url)),
      '~~': rootDir,
    },
  },
  test: {
    name: 'unit',
    environment: 'node',
    include: ['tests/unit/**/*.{human,ai}.spec.ts', 'tests/unit/**/*.spec.ts'],
    exclude: ['validation/**', 'node_modules/**', '.nuxt/**'],
    coverage: {
      provider: 'v8',
      include: ['shared/**/*.ts', 'server/modules/**/*.ts'],
      exclude: ['**/*.d.ts', '**/database.types.ts'],
      reporter: ['text', 'html', 'json-summary', 'lcov'],
      reportsDirectory: 'coverage',
    },
  },
})
