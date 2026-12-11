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

  // @nuxtjs/supabase v2 natively reads NUXT_PUBLIC_SUPABASE_URL, NUXT_PUBLIC_SUPABASE_KEY,
  // and SUPABASE_SERVICE_ROLE_KEY (aligned with SDS_shared_infra.md §5.1).
  // Disable global auth redirect so guests can browse public pages (FR-009, FR-010).
  supabase: {
    redirect: false,
    types: false,
  },

  runtimeConfig: {
    emailProvider: process.env.EMAIL_PROVIDER || 'resend',
    resendApiKey: process.env.RESEND_API_KEY || '',
    smtpUrl: process.env.SMTP_URL || '',
    emailFrom: process.env.EMAIL_FROM || '',
    googleBooksApiKey: process.env.GOOGLE_BOOKS_API_KEY || '',
    public: {
      appBaseUrl: process.env.NUXT_PUBLIC_APP_BASE_URL || 'http://localhost:3000',
    },
  },

  typescript: {
    strict: true,
    typeCheck: false,
  },
})
