import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { defineVitestProject } from '@nuxt/test-utils/config'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  test: {
    exclude: ['validation/**', 'node_modules/**', '.nuxt/**'],
    coverage: {
      provider: 'v8',
      include: ['shared/**/*.ts', 'server/modules/**/*.ts'],
      exclude: ['**/*.d.ts', '**/database.types.ts'],
      reporter: ['text', 'html', 'json-summary', 'lcov'],
      reportsDirectory: 'coverage',
    },
    projects: [
      {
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
        },
      },
      await defineVitestProject({
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.{human,ai}.spec.ts', 'tests/integration/**/*.spec.ts'],
          exclude: ['validation/**', 'node_modules/**', '.nuxt/**'],
          environment: 'nuxt',
          environmentOptions: {
            nuxt: {
              overrides: {
                supabase: {
                  url: 'http://127.0.0.1:54321',
                  key: 'test-placeholder-anon-key',
                  redirect: false,
                },
              },
            },
          },
        },
      }),
    ],
  },
})
