import { defineConfig } from 'vitest/config'
import { defineVitestProject } from '@nuxt/test-utils/config'
import {
  getCoverageConfig,
  getIntegrationInclude,
  getUnitInclude,
  resolveTestAuthor,
  unitAliases,
} from './vitest.unit.config.ts'

const author = resolveTestAuthor()
const integrationExclude = ['validation/**', 'node_modules/**', '.nuxt/**']
// CI runs this suite on its own runner. Set the exclusion on the project.
const dedicatedCronSuite = process.env.VITEST_DEDICATED_CRON_SUITE
if (dedicatedCronSuite) integrationExclude.push(dedicatedCronSuite)

export default defineConfig({
  test: {
    exclude: ['validation/**', 'node_modules/**', '.nuxt/**'],
    coverage: getCoverageConfig(author),
    projects: [
      {
        resolve: {
          alias: unitAliases,
        },
        test: {
          name: 'unit',
          environment: 'node',
          include: getUnitInclude(author),
          exclude: ['validation/**', 'node_modules/**', '.nuxt/**'],
        },
      },
      await defineVitestProject({
        test: {
          name: 'integration',
          include: getIntegrationInclude(author),
          exclude: integrationExclude,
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
