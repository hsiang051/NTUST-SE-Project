// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: [
    'validation/**',
    'supabase/**',
    'docs/**',
    'coverage/**',
    'reports/**',
    '.stryker-tmp/**',
    'shared/types/database.types.ts',
  ],
})
