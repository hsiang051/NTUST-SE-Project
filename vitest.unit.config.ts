import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export type TestAuthor = 'human' | 'ai' | undefined

const rootDir = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')

export const unitAliases = {
  '#shared': `${rootDir}/shared`,
  '#server': `${rootDir}/server`,
  '~': `${rootDir}/app`,
  '@': `${rootDir}/app`,
  '~~': rootDir,
  '@@': rootDir,
}

export function resolveTestAuthor(): TestAuthor {
  const value = process.env.TEST_AUTHOR?.trim()
  if (!value) return undefined
  if (value === 'human' || value === 'ai') return value
  throw new Error(`Invalid TEST_AUTHOR="${value}". Expected "human" or "ai".`)
}

export function getUnitInclude(author: TestAuthor): string[] {
  if (author === 'human') return ['tests/unit/**/*.human.spec.ts']
  if (author === 'ai') return ['tests/unit/**/*.ai.spec.ts']
  return ['tests/unit/**/*.{human,ai}.spec.ts']
}

export function getIntegrationInclude(author: TestAuthor): string[] {
  if (author === 'human') return ['tests/integration/**/*.human.spec.ts']
  if (author === 'ai') return ['tests/integration/**/*.ai.spec.ts']
  return ['tests/integration/**/*.{human,ai}.spec.ts']
}

export function getCoverageConfig(author: TestAuthor) {
  return {
    provider: 'v8' as const,
    include: ['shared/**/*.ts', 'server/modules/**/*.ts', 'server/utils/**/*.ts'],
    exclude: ['**/*.d.ts', '**/database.types.ts'],
    reporter: ['text', 'html', 'json-summary', 'lcov'],
    reportsDirectory: author ? `coverage/${author}` : 'coverage',
  }
}

const author = resolveTestAuthor()

/**
 * Pure Node Vitest config for fast unit tests and StrykerJS mutation testing.
 * Keeps pure domain/policy/shared tests decoupled from Nuxt SSR boot overhead
 * and supports strict TEST_AUTHOR=human|ai isolation (AGENTS.md §5).
 */
export default defineConfig({
  resolve: {
    alias: unitAliases,
  },
  test: {
    name: 'unit',
    environment: 'node',
    include: getUnitInclude(author),
    exclude: ['validation/**', 'node_modules/**', '.nuxt/**'],
    coverage: getCoverageConfig(author),
  },
})
