// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  telemetry: false,
  devtools: { enabled: true },

  modules: [
    '@nuxt/ui',
    '@pinia/nuxt',
    '@nuxtjs/supabase',
    '@nuxt/eslint',
  ],

  css: ['~/assets/css/main.css'],

  // Server handlers use Nitro's H3 helpers. Vue's setResponseStatus has the
  // same name but is a no-op in a client context.
  imports: {
    transform: { exclude: [/[\\/]server[\\/](?:api|middleware|modules|utils)[\\/]/] },
  },

  // Keep empty string defaults so Nitro preserves these runtimeConfig keys in Docker builds
  // without build-time env vars; override at runtime via NUXT_PUBLIC_SUPABASE_URL,
  // NUXT_PUBLIC_SUPABASE_KEY, and NUXT_SUPABASE_SECRET_KEY (aligned with SDS_shared_infra.md §5.1).
  // Disable global auth redirect so guests can browse public pages (FR-009, FR-010).
  supabase: {
    redirect: false,
    // Keep false while no tables exist; switch to '~~/shared/types/database.types.ts'
    // after the first migration generates shared/types/database.types.ts via `pnpm db:types`.
    types: false,
    url: '',
    key: '',
    secretKey: '',
    // Safe HTTPS default for production builds; overridable at runtime via
    // NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE="false" for local HTTP previews.
    cookieOptions: {
      secure: true,
    },
  },

  $development: {
    supabase: {
      // Allow plain HTTP local development (http://localhost:3000 & http://127.0.0.1:3000)
      cookieOptions: {
        secure: false,
      },
    },
  },

  // Defaults only; override at runtime via NUXT_* / NUXT_PUBLIC_* env vars (Docker-safe).
  runtimeConfig: {
    emailProvider: 'resend',
    resendApiKey: '',
    smtpUrl: '',
    emailFrom: '',
    googleBooksApiKey: '',
    public: {
      appBaseUrl: 'http://localhost:3000',
    },
  },

  typescript: {
    strict: true,
    typeCheck: false,
  },
})
