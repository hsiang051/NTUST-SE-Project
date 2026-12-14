// @vitest-environment node
/**
 * [FR-001][UT-ACC-01][UT-ACC-03][UT-ACC-04][INT-ACC-04] 註冊 HTTP 與 platform RPC 的輸入及衝突契約。
 * [FR-003][NFR-005][INT-ACC-04] 驗證頁的 SSR Header 與 GET 預載保護。
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '#shared/types/database.types'
import { createTest } from '@nuxt/test-utils/e2e'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SupabaseAccountRepository } from '#server/modules/account/account.repository'
import { verificationStack } from './verification-stack.fixture'

const stack = verificationStack()
let app: ReturnType<typeof createTest> | undefined
let local: Awaited<ReturnType<typeof stack.start>>
let client: SupabaseClient<Database>
let origin: string

beforeAll(async () => {
  local = await stack.start()
  client = createClient<Database>(local.url, local.serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const reservation = createServer()
  const port = await new Promise<number>((resolve, reject) => {
    reservation.once('error', reject)
    reservation.listen(0, '127.0.0.1', () => {
      const { port } = reservation.address() as AddressInfo
      reservation.close(error => error ? reject(error) : resolve(port))
    })
  })
  origin = `http://127.0.0.1:${port}`
  app = createTest({
    rootDir: process.cwd(),
    dev: false,
    port,
    browser: false,
    env: {
      NUXT_PUBLIC_SUPABASE_URL: local.url,
      NUXT_PUBLIC_SUPABASE_KEY: local.anonKey,
      NUXT_SUPABASE_SECRET_KEY: local.serviceKey,
      NUXT_PUBLIC_SUPABASE_COOKIE_OPTIONS_SECURE: 'false',
      NUXT_PUBLIC_APP_BASE_URL: origin,
      NUXT_EMAIL_PROVIDER: 'nodemailer',
      NUXT_EMAIL_FROM: 'verification@example.test',
      NUXT_SMTP_URL: local.smtp,
      NUXT_RESEND_API_KEY: '',
    },
  })
  await app.beforeAll()
}, 420_000)

afterAll(async () => {
  try {
    await app?.afterAll()
  }
  finally {
    await stack.stop()
  }
}, 60_000)

function register(body: string | undefined) {
  return fetch(new URL('/api/auth/register', origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
}

function rpcArgs(overrides: Partial<Database['public']['Functions']['register_user_with_verification_token']['Args']> = {}) {
  return {
    p_user_id: randomUUID(),
    p_email: `${randomUUID()}@example.test`,
    p_nickname: '合成讀者',
    p_token_hash: randomBytes(32).toString('hex'),
    p_expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
    ...overrides,
  }
}

describe('[FR-001][UT-ACC-01][INT-ACC-04] 註冊 HTTP 輸入', () => {
  it.each([
    { label: '空 body', body: undefined },
    { label: 'null', body: 'null' },
    { label: '陣列', body: '[]' },
    { label: '字串', body: '"reader"' },
    { label: '數字', body: '42' },
    { label: '布林', body: 'false' },
    { label: '無法解析的 JSON', body: '{' },
  ])('[FR-001][UT-ACC-01][INT-ACC-04] $label 回同一個中文 400 VALIDATION_ERROR', async ({ body }) => {
    const response = await register(body)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: '請提供有效的請求內容' },
    })
  })

  it('[FR-001][UT-ACC-01][INT-ACC-04] 合法物件的空白 Email 仍指向 Email 格式錯誤', async () => {
    const response = await register(JSON.stringify({
      email: '   ', nickname: '合成讀者', password: `Aa0${randomBytes(18).toString('hex')}`,
    }))
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Email 格式不正確' },
    })
  })
})

describe('[FR-001][UT-ACC-03][UT-ACC-04][INT-ACC-04] 0012 註冊 RPC 與 Repository', () => {
  it('[FR-001][UT-ACC-03][INT-ACC-04] 違反不分大小寫的 Email 唯一索引時，RPC 回 EMAIL_ALREADY_REGISTERED，Repository 映射成 409', async () => {
    const registered = rpcArgs()
    const { error } = await client.rpc('register_user_with_verification_token', registered).single()
    expect(error).toBeNull()

    const attempted = rpcArgs({ p_email: registered.p_email.toUpperCase() })
    const conflict = await client.rpc('register_user_with_verification_token', attempted).single()
    expect(conflict.error).toMatchObject({ code: 'P0001', message: 'EMAIL_ALREADY_REGISTERED' })
    expect(conflict.data).toBeNull()

    const repository = new SupabaseAccountRepository({
      getServiceRoleClient: () => client,
      getUserClient: async () => { throw new Error('Registration requires the service client') },
    })
    await expect(repository.createUserWithToken({
      authUserId: attempted.p_user_id,
      email: attempted.p_email,
      nickname: attempted.p_nickname,
      tokenHash: attempted.p_token_hash,
      expiresAtIso: attempted.p_expires_at,
    })).rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 })

    expect(stack.sql(`SELECT
      (SELECT count(*) FROM public.users WHERE lower(email) = '${registered.p_email}') = 1
      AND (SELECT count(*) FROM public.email_verification_tokens WHERE user_id = '${registered.p_user_id}') = 1
      AND NOT EXISTS (SELECT FROM public.users WHERE id = '${attempted.p_user_id}')
      AND NOT EXISTS (SELECT FROM public.email_verification_tokens WHERE token_hash = '${attempted.p_token_hash}');`)).toBe('t')
  })

  it.each([
    { label: 'null Email', invalid: { p_email: null } },
    { label: 'null Token 摘要', invalid: { p_token_hash: null } },
    { label: '格式錯誤的 Token 摘要', invalid: { p_token_hash: 'invalid-digest' } },
  ])('[FR-001][UT-ACC-04][INT-ACC-04] $label 回 INVALID_REGISTRATION_PAYLOAD，沒有寫入會員或 Token', async ({ invalid }) => {
    const args = rpcArgs()
    // Use the wire API for null inputs excluded by the generated RPC types.
    const response = await fetch(new URL('/rest/v1/rpc/register_user_with_verification_token', local.url), {
      method: 'POST',
      headers: {
        apikey: local.serviceKey,
        Authorization: `Bearer ${local.serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...args, ...invalid }),
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'P0001', message: 'INVALID_REGISTRATION_PAYLOAD' })
    expect(stack.sql(`SELECT NOT EXISTS (SELECT FROM public.users WHERE id = '${args.p_user_id}')
      AND NOT EXISTS (SELECT FROM public.email_verification_tokens WHERE user_id = '${args.p_user_id}');`)).toBe('t')
  })
})

it('[FR-003][NFR-005][INT-ACC-04] 驗證頁 GET 預載保留防快取及 Referrer Header，原 Token 之後仍可 POST', async () => {
  const token = randomBytes(32).toString('hex')
  const args = rpcArgs({ p_token_hash: createHash('sha256').update(token).digest('hex') })
  const { error } = await client.rpc('register_user_with_verification_token', args).single()
  expect(error).toBeNull()

  const url = new URL('/auth/verify', origin)
  url.searchParams.set('token', token)
  const preview = await fetch(url, { redirect: 'manual', headers: { Accept: 'text/html' } })
  try {
    expect(preview.status).toBe(200)
    expect(preview.headers.get('Cache-Control')).toBe('no-store')
    expect(preview.headers.get('Referrer-Policy')).toBe('no-referrer')
  }
  finally {
    await preview.body?.cancel()
  }

  expect(stack.sql(`SELECT NOT u.is_email_verified AND t.used_at IS NULL
    FROM public.users u JOIN public.email_verification_tokens t ON t.user_id = u.id
    WHERE u.id = '${args.p_user_id}';`)).toBe('t')
  const response = await fetch(new URL('/api/auth/verify-email', origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ verified: true })
})
