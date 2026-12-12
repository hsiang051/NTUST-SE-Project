const testAuthor = process.env.TEST_AUTHOR?.trim()
if (testAuthor && testAuthor !== 'human' && testAuthor !== 'ai') {
  throw new Error(`Invalid TEST_AUTHOR="${testAuthor}". Expected "human" or "ai".`)
}
const reportSubdir = testAuthor ? `/${testAuthor}` : ''

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  packageManager: 'pnpm',
  // Explicit plugin listing is required under pnpm strict node_modules isolation
  plugins: ['@stryker-mutator/vitest-runner'],
  testRunner: 'vitest',
  vitest: {
    // Point StrykerJS at the pure Node unit config to avoid Nuxt SSR boot overhead.
    // Child Vitest workers inherit TEST_AUTHOR=human|ai for isolated comparison (AGENTS.md §5).
    configFile: 'vitest.unit.config.ts',
  },
  coverageAnalysis: 'perTest',
  // Default smoke target; override via `--mutate server/modules/<mod>/*.policy.ts`
  // when comparing human vs AI tests under identical conditions (AGENTS.md §5).
  mutate: ['shared/utils/isbn.ts'],
  reporters: ['progress', 'clear-text', 'html', 'json'],
  htmlReporter: {
    fileName: `reports/mutation${reportSubdir}/index.html`,
  },
  jsonReporter: {
    fileName: `reports/mutation${reportSubdir}/mutation.json`,
  },
  tempDirName: '.stryker-tmp',
  // Keep generated Nuxt tsconfig references inside Stryker's sandbox while skipping non-code dirs
  ignorePatterns: [
    '!.nuxt/tsconfig.*.json',
    'validation',
    'docs',
    'supabase',
    'coverage',
    'reports',
  ],
}
